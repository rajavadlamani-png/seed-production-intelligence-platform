import { createClient } from "npm:@supabase/supabase-js@2.95.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
function keyring(name: string) {
  try { return JSON.parse(Deno.env.get(name) ?? "{}"); } catch { return {}; }
}
const PUBLISHABLE_KEYS = keyring("SUPABASE_PUBLISHABLE_KEYS");
const SECRET_KEYS = keyring("SUPABASE_SECRET_KEYS");
const SUPABASE_ANON_KEY =
  Deno.env.get("SUPABASE_ANON_KEY") ??
  Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ??
  PUBLISHABLE_KEYS.default ??
  "";
const SUPABASE_SERVICE_ROLE_KEY =
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
  Deno.env.get("SUPABASE_SECRET_KEY") ??
  SECRET_KEYS.default ??
  "";
const AUTHORIZED_USER_ID = "3ea28d32-2c4c-4a95-8918-d80c71b0234a";

const TOKEN_URL =
  "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token";
const STATISTICS_URL = "https://sh.dataspace.copernicus.eu/statistics/v1";
const COLLECTION_ID = "6303088f-3c19-4967-9038-119267c6d090";
const DATA_TYPE = "byoc-" + COLLECTION_ID;
const VERSION = "ANVORA-CLMS-NDVI-V3-STATISTICS-0.1.1";
const PRODUCT_START = "2014-01-21";
const ALLOWED_ORIGIN = "https://rajavadlamani-png.github.io";

const EVALSCRIPT = `//VERSION=3
const factor = 1 / 250;
const offset = -2 / 25;
function setup() {
  return {
    input: ["NDVI", "dataMask"],
    output: [
      { id: "ndvi", bands: 1, sampleType: "FLOAT32" },
      { id: "dataMask", bands: 1 }
    ]
  };
}
function evaluatePixel(samples) {
  const raw = samples.NDVI;
  const excluded = samples.dataMask === 0 || [252, 253, 254, 255].includes(raw);
  if (excluded) return { ndvi: [NaN], dataMask: [0] };
  return {
    ndvi: [raw * factor + offset],
    dataMask: [samples.dataMask]
  };
}`;

const corsHeaders = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin",
  "Content-Type": "application/json",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}
function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function inspectGeometry(geometry: any) {
  if (!geometry || !["Polygon", "MultiPolygon"].includes(geometry.type) ||
      !Array.isArray(geometry.coordinates)) {
    throw new Error("The registered boundary must be a Polygon or MultiPolygon.");
  }
  let vertices = 0;
  const positions: number[][] = [];
  const visit = (value: any) => {
    if (!Array.isArray(value)) throw new Error("Invalid registered GeoJSON coordinates.");
    if (value.length >= 2 && typeof value[0] === "number" && typeof value[1] === "number") {
      const lon = value[0], lat = value[1];
      if (!Number.isFinite(lon) || !Number.isFinite(lat) ||
          lon < -180 || lon > 180 || lat < -90 || lat > 90) {
        throw new Error("Registered boundary coordinates are not valid WGS84 longitude/latitude.");
      }
      positions.push([lon, lat]);
      vertices++;
      return;
    }
    for (const child of value) visit(child);
  };
  visit(geometry.coordinates);
  if (vertices < 4 || vertices > 10000) throw new Error("Boundary must contain 4 to 10,000 coordinate positions.");
  const xs = positions.map((p) => p[0]), ys = positions.map((p) => p[1]);
  const bbox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  if (!(bbox[0] < bbox[2] && bbox[1] < bbox[3]) ||
      bbox[2] - bbox[0] > 5 || bbox[3] - bbox[1] > 5) {
    throw new Error("Registered boundary extent is invalid or exceeds five degrees.");
  }
  return { bbox, vertices, latitude: (bbox[1] + bbox[3]) / 2 };
}

function validateDates(from: unknown, to: unknown) {
  if (!isDate(from) || !isDate(to) || from > to) {
    throw new Error("Provide valid start and end dates in YYYY-MM-DD format.");
  }
  const today = new Date().toISOString().slice(0, 10);
  if (from < PRODUCT_START || to > today) {
    throw new Error("The period must be between 2014-01-21 and today.");
  }
  const days = (Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000;
  if (days > 366) throw new Error("Request at most 366 days per call; process longer histories in yearly chunks.");
  return { from, to };
}

function buildStatisticsRequest(geometry: any, from: string, to: string) {
  const { bbox, latitude } = inspectGeometry(geometry);
  // CRS84 degree resolution approximates 300 m at the registered field's representative latitude.
  const resx = 300 / (111320 * Math.max(0.1, Math.cos(latitude * Math.PI / 180)));
  const resy = 300 / 110574;
  return {
    input: {
      bounds: {
        bbox,
        geometry,
        properties: { crs: "http://www.opengis.net/def/crs/OGC/1.3/CRS84" }
      },
      data: [{
        type: DATA_TYPE,
        dataFilter: {
          timeRange: {
            from: from + "T00:00:00Z",
            to: to + "T23:59:59Z"
          }
        }
      }]
    },
    aggregation: {
      timeRange: {
        from: from + "T00:00:00Z",
        to: to + "T23:59:59Z"
      },
      aggregationInterval: { of: "P10D", lastIntervalBehavior: "SHORTEN" },
      evalscript: EVALSCRIPT,
      resx,
      resy
    },
    calculations: {
      ndvi: { statistics: { default: { percentiles: { k: [10, 50, 90] } } } }
    }
  };
}

async function getCopernicusToken() {
  const clientId = Deno.env.get("COPERNICUS_CLIENT_ID") ?? "";
  const clientSecret = Deno.env.get("COPERNICUS_CLIENT_SECRET") ?? "";
  if (!clientId || !clientSecret) throw new Error("Copernicus service credentials are not configured on the server.");
  const form = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: clientId,
    client_secret: clientSecret
  });
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString()
  });
  const text = await response.text();
  let data: any = {};
  try { data = text ? JSON.parse(text) : {}; } catch { /* sanitized below */ }
  if (!response.ok || typeof data.access_token !== "string") {
    throw new Error("Copernicus OAuth token request failed (HTTP " + response.status + ").");
  }
  return data.access_token as string;
}

async function getStatistics(payload: unknown, token: string) {
  const response = await fetch(STATISTICS_URL, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
      Accept: "application/json"
    },
    body: JSON.stringify(payload)
  });
  const text = await response.text();
  let data: any = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
  if (!response.ok) {
    const message = typeof data.message === "string" ? data.message.slice(0, 300) : "request rejected";
    throw new Error("Copernicus Statistics API returned HTTP " + response.status + ": " + message);
  }
  if (!Array.isArray(data.data)) throw new Error("Copernicus returned an unexpected statistics response.");
  return data;
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    const origin = request.headers.get("Origin");
    if (origin && origin !== ALLOWED_ORIGIN) return new Response("Origin not allowed.", { status: 403 });
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") return json({ error: "Use POST." }, 405);
  const origin = request.headers.get("Origin");
  if (origin && origin !== ALLOWED_ORIGIN) return json({ error: "Origin not allowed." }, 403);

  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: "Supabase function configuration is incomplete." }, 500);
  }
  const authorization = request.headers.get("Authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) return json({ error: "Sign in required." }, 401);

  const authClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const accessToken = authorization.slice("Bearer ".length).trim();
  if (!accessToken) return json({ error: "Sign in required." }, 401);
  const { data: userData, error: authError } = await authClient.auth.getUser(accessToken);
  if (authError || !userData.user) return json({ error: "Session invalid or expired." }, 401);
  if (userData.user.id !== AUTHORIZED_USER_ID) return json({ error: "Not authorised for this audit workspace." }, 403);

  let body: any;
  try { body = await request.json(); } catch { return json({ error: "Request body must be valid JSON." }, 400); }
  if (typeof body.requestId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.requestId)) {
    return json({ error: "A valid SOC requestId is required." }, 400);
  }

  let dates: { from: string; to: string };
  try { dates = validateDates(body.from, body.to); } catch (error) {
    return json({ error: (error as Error).message }, 400);
  }

  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: socRequest, error: requestError } = await admin
    .from("soc_audit_requests")
    .select("id,field_id,boundary_id,audit_mode")
    .eq("id", body.requestId)
    .maybeSingle();
  if (requestError || !socRequest) return json({ error: "SOC audit request was not found." }, 404);
  if (!["SOC", "BOTH"].includes(socRequest.audit_mode)) return json({ error: "Request is not configured for SOC analysis." }, 409);

  const { data: boundary, error: boundaryError } = await admin
    .from("audit_boundaries")
    .select("id,field_id,geometry_geojson,source_sha256")
    .eq("id", socRequest.boundary_id)
    .maybeSingle();
  if (boundaryError || !boundary || boundary.field_id !== socRequest.field_id || !boundary.geometry_geojson) {
    return json({ error: "The registered KML boundary could not be verified for this SOC request." }, 422);
  }

  let geometryInfo: ReturnType<typeof inspectGeometry>;
  let payload: ReturnType<typeof buildStatisticsRequest>;
  try {
    geometryInfo = inspectGeometry(boundary.geometry_geojson);
    payload = buildStatisticsRequest(boundary.geometry_geojson, dates.from, dates.to);
  } catch (error) {
    return json({ error: (error as Error).message }, 422);
  }

  try {
    const token = await getCopernicusToken();
    const providerResponse = await getStatistics(payload, token);
    const responseJson = JSON.stringify(providerResponse);
    const responseHash = await sha256(responseJson);
    const geometryHash = await sha256(JSON.stringify(boundary.geometry_geojson));

    const rows = providerResponse.data.map((entry: any) => {
      const stats = entry?.outputs?.ndvi?.bands?.B0?.stats ?? {};
      const validPixelCount = Math.max(0, Math.trunc(numberOrNull(stats.sampleCount) ?? 0));
      return {
        request_id: socRequest.id,
        source_name: "Copernicus Land Monitoring Service",
        collection_id: COLLECTION_ID,
        product_version: "V3",
        nominal_resolution_m: 300,
        interval_start: entry?.interval?.from,
        interval_end: entry?.interval?.to,
        ndvi_mean: numberOrNull(stats.mean),
        ndvi_median: numberOrNull(stats.percentiles?.["50.0"]),
        ndvi_p10: numberOrNull(stats.percentiles?.["10.0"]),
        ndvi_p90: numberOrNull(stats.percentiles?.["90.0"]),
        ndvi_standard_deviation: numberOrNull(stats.stDev),
        valid_pixel_count: validPixelCount,
        no_data_count: numberOrNull(stats.noDataCount),
        spatial_support_status: validPixelCount === 0 ? "NO_VALID_PIXELS" :
          validPixelCount < 3 ? "LOW_PIXEL_SUPPORT" : "PIXEL_SUPPORT_RECORDED",
        geometry_sha256: geometryHash,
        response_sha256: responseHash,
        processing_version: VERSION,
        provider_statistics: stats
      };
    }).filter((row: any) => typeof row.interval_start === "string" &&
      typeof row.interval_end === "string" && row.interval_end > row.interval_start);

    if (!rows.length) return json({ error: "Copernicus returned no dated NDVI statistics for the requested period." }, 502);

    const { data: savedRows, error: saveError } = await admin
      .from("soc_vegetation_observations")
      .upsert(rows, {
        onConflict: "request_id,collection_id,interval_start,interval_end,processing_version",
        ignoreDuplicates: true
      })
      .select("id");
    if (saveError) {
      return json({ error: "Could not persist NDVI observations. Confirm the SOC migration is applied: " + saveError.message.slice(0, 250) }, 500);
    }

    return json({
      status: "OK",
      requestId: socRequest.id,
      fieldId: socRequest.field_id,
      boundaryId: boundary.id,
      boundarySha256: boundary.source_sha256,
      geometrySha256: geometryHash,
      source: "Copernicus Land Monitoring Service NDVI 300m 10-daily V3",
      collectionId: COLLECTION_ID,
      dataType: DATA_TYPE,
      nominalResolutionM: 300,
      aggregationInterval: "P10D",
      requestedPeriod: dates,
      geometryType: boundary.geometry_geojson.type,
      geometryVertexCount: geometryInfo.vertices,
      spatialResolution: {
        crs: "OGC:CRS84",
        resxDegrees: payload.aggregation.resx,
        resyDegrees: payload.aggregation.resy,
        method: "Approximate 300 m at the registered field representative latitude"
      },
      processingVersion: VERSION,
      validPixelPolicy: "Official CLMS V3 DN scale/offset; excludes source dataMask=0 and NDVI DN 252-255. No undocumented QFLAG interpretation.",
      spatialStatistic: "Per-dekad pixel-sample statistics for the registered polygon; not exact area-weighted pixel-intersection statistics.",
      providerIntervalCount: rows.length,
      newlySavedCount: savedRows?.length ?? 0,
      observations: rows.map((row: any) => ({
        intervalStart: row.interval_start,
        intervalEnd: row.interval_end,
        mean: row.ndvi_mean,
        median: row.ndvi_median,
        p10: row.ndvi_p10,
        p90: row.ndvi_p90,
        standardDeviation: row.ndvi_standard_deviation,
        validPixelCount: row.valid_pixel_count,
        noDataCount: row.no_data_count,
        spatialSupport: row.spatial_support_status
      })),
      limitations: [
        "This is vegetation greenness evidence, not measured or modelled SOC stock change.",
        "Statistics are pixel-sample summaries, not exact area-weighted polygon statistics.",
        "NoData counts are not converted into a field-area coverage percentage.",
        "Low valid pixel counts indicate weak spatial support, especially for small fields.",
        "The annual trend is calculated separately from the persisted dekadal observations."
      ]
    });
  } catch (error) {
    return json({ error: (error as Error).message.slice(0, 700) }, 502);
  }
});
