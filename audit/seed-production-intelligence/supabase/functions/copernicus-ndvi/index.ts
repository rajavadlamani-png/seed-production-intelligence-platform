import { createClient } from "npm:@supabase/supabase-js@2.95.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY =
  Deno.env.get("SUPABASE_ANON_KEY") ??
  Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ??
  "";
const AUTHORIZED_USER_ID = "3ea28d32-2c4c-4a95-8918-d80c71b0234a";

const TOKEN_URL =
  "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token";
const STATISTICS_URL = "https://sh.dataspace.copernicus.eu/statistics/v1";
const COLLECTION_ID = "6303088f-3c19-4967-9038-119267c6d090";
const DATA_TYPE = "byoc-" + COLLECTION_ID;
const VERSION = "ANVORA-CLMS-NDVI-V3-STATISTICS-0.1.0";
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
  if (excluded) {
    return { ndvi: [NaN], dataMask: [0] };
  }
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

function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function inspectGeometry(geometry: any) {
  if (!geometry || !["Polygon", "MultiPolygon"].includes(geometry.type) ||
      !Array.isArray(geometry.coordinates)) {
    throw new Error("A KML-derived Polygon or MultiPolygon geometry is required.");
  }

  let vertices = 0;
  const positions: number[][] = [];
  const visit = (value: any) => {
    if (!Array.isArray(value)) throw new Error("Invalid GeoJSON coordinate array.");
    if (value.length >= 2 && typeof value[0] === "number" && typeof value[1] === "number") {
      const lon = value[0], lat = value[1];
      if (!Number.isFinite(lon) || !Number.isFinite(lat) ||
          lon < -180 || lon > 180 || lat < -90 || lat > 90) {
        throw new Error("Geometry coordinates must be valid WGS84 longitude/latitude.");
      }
      positions.push([lon, lat]);
      vertices++;
      return;
    }
    for (const child of value) visit(child);
  };
  visit(geometry.coordinates);
  if (vertices < 4 || vertices > 10000) throw new Error("Geometry must contain 4 to 10,000 coordinate positions.");

  const xs = positions.map((p) => p[0]);
  const ys = positions.map((p) => p[1]);
  const bbox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  if (!(bbox[0] < bbox[2] && bbox[1] < bbox[3])) {
    throw new Error("Geometry has no valid two-dimensional extent.");
  }
  if (bbox[2] - bbox[0] > 5 || bbox[3] - bbox[1] > 5) {
    throw new Error("Geometry extent exceeds the five-degree prototype request limit.");
  }
  return { bbox, vertices, centroidLatitude: (bbox[1] + bbox[3]) / 2 };
}

function validateDateRange(from: unknown, to: unknown) {
  if (!isDate(from) || !isDate(to) || from > to) {
    throw new Error("Provide valid start and end dates in YYYY-MM-DD format.");
  }
  const today = new Date().toISOString().slice(0, 10);
  if (from < PRODUCT_START || to > today) {
    throw new Error("The requested period must be between 2014-01-21 and today.");
  }
  const days = (Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000;
  if (days > 366) throw new Error("Request at most 366 days per call; process longer histories in yearly chunks.");
  return { from, to };
}

function buildStatsRequest(geometry: any, from: string, to: string) {
  const { bbox, centroidLatitude } = inspectGeometry(geometry);
  const cosine = Math.max(0.1, Math.cos(centroidLatitude * Math.PI / 180));
  // CRS84 resolution is approximate at the polygon's representative latitude.
  const resx = 300 / (111320 * cosine);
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
      ndvi: {
        statistics: {
          default: { percentiles: { k: [10, 50, 90] } }
        }
      }
    }
  };
}

async function getCopernicusToken() {
  const clientId = Deno.env.get("COPERNICUS_CLIENT_ID") ?? "";
  const clientSecret = Deno.env.get("COPERNICUS_CLIENT_SECRET") ?? "";
  if (!clientId || !clientSecret) {
    throw new Error("Copernicus service credentials are not configured on the server.");
  }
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
    const providerMessage = typeof data.message === "string" ? data.message.slice(0, 300) : "request rejected";
    throw new Error("Copernicus Statistics API returned HTTP " + response.status + ": " + providerMessage);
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

  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    return json({ error: "Supabase function configuration is incomplete." }, 500);
  }

  const authorization = request.headers.get("Authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) return json({ error: "Sign in required." }, 401);

  const authClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: userData, error: authError } = await authClient.auth.getUser();
  if (authError || !userData.user) return json({ error: "Session invalid or expired." }, 401);
  if (userData.user.id !== AUTHORIZED_USER_ID) return json({ error: "Not authorised for this audit workspace." }, 403);

  let body: any;
  try { body = await request.json(); } catch { return json({ error: "Request body must be valid JSON." }, 400); }

  let dates: { from: string; to: string };
  let geometryInfo: ReturnType<typeof inspectGeometry>;
  let payload: ReturnType<typeof buildStatsRequest>;
  try {
    dates = validateDateRange(body.from, body.to);
    geometryInfo = inspectGeometry(body.geometry);
    payload = buildStatsRequest(body.geometry, dates.from, dates.to);
  } catch (error) {
    return json({ error: (error as Error).message }, 400);
  }

  try {
    const token = await getCopernicusToken();
    const result = await getStatistics(payload, token);
    const observations = result.data.map((entry: any) => {
      const stats = entry?.outputs?.ndvi?.bands?.B0?.stats ?? {};
      const count = Number.isFinite(Number(stats.sampleCount)) ? Number(stats.sampleCount) : 0;
      return {
        intervalStart: entry?.interval?.from ?? null,
        intervalEnd: entry?.interval?.to ?? null,
        mean: Number.isFinite(Number(stats.mean)) ? Number(stats.mean) : null,
        median: Number.isFinite(Number(stats.percentiles?.["50.0"])) ? Number(stats.percentiles["50.0"]) : null,
        p10: Number.isFinite(Number(stats.percentiles?.["10.0"])) ? Number(stats.percentiles["10.0"]) : null,
        p90: Number.isFinite(Number(stats.percentiles?.["90.0"])) ? Number(stats.percentiles["90.0"]) : null,
        standardDeviation: Number.isFinite(Number(stats.stDev)) ? Number(stats.stDev) : null,
        validPixelCount: count,
        noDataCount: Number.isFinite(Number(stats.noDataCount)) ? Number(stats.noDataCount) : null,
        spatialSupport: count === 0 ? "NO_VALID_PIXELS" : count < 3 ? "LOW_PIXEL_SUPPORT" : "PIXEL_SUPPORT_RECORDED"
      };
    }).filter((row: any) => row.intervalStart !== null);

    return json({
      status: "OK",
      source: "Copernicus Land Monitoring Service NDVI 300m 10-daily V3",
      collectionId: COLLECTION_ID,
      dataType: DATA_TYPE,
      productVersion: "V3",
      nominalResolutionM: 300,
      aggregationInterval: "P10D",
      requestedPeriod: dates,
      geometryType: body.geometry.type,
      geometryVertexCount: geometryInfo.vertices,
      spatialResolution: {
        crs: "OGC:CRS84",
        resxDegrees: payload.aggregation.resx,
        resyDegrees: payload.aggregation.resy,
        method: "Approximate 300 m at the KML polygon representative latitude"
      },
      processingVersion: VERSION,
      validPixelPolicy: "Uses the official CLMS NDVI V3 scale/offset and excludes source dataMask=0 and NDVI DN 252-255. No undocumented QFLAG bit interpretation is applied.",
      spatialStatistic: "Per-dekad statistics across valid nominal 300 m samples intersecting the submitted polygon; not exact area-weighted pixel-intersection statistics.",
      observationCount: observations.length,
      observations,
      limitations: [
        "This is vegetation greenness evidence, not measured or modelled SOC stock change.",
        "The provider statistics are pixel-sample summaries, not exact area-weighted polygon statistics.",
        "NoData counts include masked samples; they are not reported as a field-area coverage percentage.",
        "A low valid pixel count indicates weak spatial support, especially for small fields.",
        "The response is not persisted. Persistence and report integration require the SOC schema migration and separate review."
      ]
    });
  } catch (error) {
    return json({ error: (error as Error).message.slice(0, 700) }, 502);
  }
});
