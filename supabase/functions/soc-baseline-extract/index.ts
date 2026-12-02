import { createClient } from "npm:@supabase/supabase-js@2.95.0";
import { fromUrl } from "npm:geotiff@2.1.3";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { extractOpenLandMapSocFromAssets } = require("../../../soc/openlandmap-cog.js");
const { discoverOpenLandMapSocAsset } = require("../../../soc/openlandmap-stac.js");

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY") ?? "";
const MINIMUM_COVERAGE_FRACTION = 0.95;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: CORS });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  if (!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY) return json({ error: "Supabase server configuration is incomplete." }, 500);

  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return json({ error: "Sign in to calculate an SOC baseline." }, 401);
  const auth = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: authData, error: authError } = await auth.auth.getUser();
  if (authError || !authData?.user) return json({ error: "Your session is invalid or expired. Sign in again." }, 401);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Request body must be valid JSON." }, 400); }
  const fieldId = typeof body?.fieldId === "string" ? body.fieldId.trim() : "";
  if (!fieldId || fieldId.length > 100) return json({ error: "Provide one registered field ID." }, 400);

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: memberships, error: membershipError } = await admin
    .from("company_memberships").select("company_id")
    .eq("user_id", authData.user.id).eq("status", "active");
  if (membershipError) return json({ error: "Could not verify company access." }, 500);
  const companyIds = [...new Set((memberships || []).map((m: any) => m.company_id))];
  if (!companyIds.length) return json({ error: "No active company workspace is available for this account." }, 403);

  const { data: field, error: fieldError } = await admin
    .from("beta_field_records").select("id,company_id,field_no")
    .eq("id", fieldId).maybeSingle();
  if (fieldError) return json({ error: "Could not load the registered field record." }, 500);
  if (!field || !companyIds.includes(field.company_id)) {
    return json({ error: "The requested field is not available in your company workspace." }, 403);
  }

  try {
    const { data: boundary, error: boundaryError } = await admin.rpc("resolve_s1_kml_boundary_for_beta_field", {
      p_field_record_id: field.id
    });
    if (boundaryError) throw new Error("Could not resolve the authoritative registered KML boundary: " + boundaryError.message);
    if (!boundary?.geometry_geojson || !boundary?.boundary_version_id || !boundary?.source_reference) {
      throw new Error("No authoritative imported KML boundary was returned. SOC extraction stopped.");
    }

    const stac = await discoverOpenLandMapSocAsset();
    const result = await extractOpenLandMapSocFromAssets({
      geometry: boundary.geometry_geojson,
      assets: [{
        ...stac.asset,
        epsg: stac.asset.epsg,
        scale: stac.asset.scale,
        offset: stac.asset.offset,
        nodata: stac.asset.nodata
      }],
      minimumCoverageFraction: MINIMUM_COVERAGE_FRACTION
    }, fromUrl);

    const boundaryHashBytes = new TextEncoder().encode(JSON.stringify(boundary.geometry_geojson));
    const boundaryHash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", boundaryHashBytes))]
      .map(x => x.toString(16).padStart(2, "0")).join("");

    return json({
      ...result,
      provenance: {
        provider: stac.provider,
        collectionId: stac.collectionId,
        itemId: stac.itemId,
        collectionUrl: stac.collectionUrl,
        itemUrl: stac.itemUrl,
        sourceAssetKey: stac.asset.key,
        sourceReference: stac.asset.sourceReference,
        datasetVersion: stac.asset.datasetVersion,
        license: stac.license,
        temporalPeriod: stac.temporalPeriod,
        retrievedAt: new Date().toISOString(),
        fieldRecordId: field.id,
        fieldNo: field.field_no,
        companyId: field.company_id,
        boundaryVersionId: boundary.boundary_version_id,
        boundarySourceReference: boundary.source_reference,
        boundaryGeoJsonSha256: boundaryHash
      },
      execution: {
        service: "soc-baseline-extract",
        reader: "geotiff@2.1.3",
        authenticatedUserId: authData.user.id,
        minimumCoverageFraction: MINIMUM_COVERAGE_FRACTION,
        generatedAt: new Date().toISOString(),
        persistence: "NOT_PERSISTED"
      }
    });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "SOC raster extraction failed." }, 422);
  }
});
