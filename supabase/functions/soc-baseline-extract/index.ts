import { createClient } from "npm:@supabase/supabase-js@2.95.0";
import { fromUrl } from "npm:geotiff@2.1.3";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { extractOpenLandMapSocFromAssets } = require("../../../soc/openlandmap-cog.js");

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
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
  if (!SUPABASE_URL || !ANON_KEY) return json({ error: "Supabase authentication configuration is incomplete." }, 500);

  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return json({ error: "Sign in to extract an SOC baseline." }, 401);

  const auth = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data, error } = await auth.auth.getUser();
  if (error || !data?.user) return json({ error: "Your session is invalid or expired. Sign in again." }, 401);

  try {
    const body = await req.json();
    if (!body || !body.geometry || !Array.isArray(body.assets)) {
      return json({ error: "Provide the registered field GeoJSON geometry and resolved OpenLandMap COG assets." }, 400);
    }
    if (body.assets.length > 12) return json({ error: "A maximum of 12 intersecting COG assets may be processed per request." }, 400);
    const result = await extractOpenLandMapSocFromAssets({
      geometry: body.geometry,
      assets: body.assets,
      minimumCoverageFraction: body.minimumCoverageFraction
    }, fromUrl);
    return json({
      ...result,
      execution: {
        service: "soc-baseline-extract",
        reader: "geotiff@2.1.3",
        authenticatedUserId: data.user.id,
        generatedAt: new Date().toISOString(),
        persistence: "NOT_PERSISTED"
      }
    });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "SOC raster extraction failed." }, 422);
  }
});
