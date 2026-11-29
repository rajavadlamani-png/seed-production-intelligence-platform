/**
 * Single Drainage Audit — authenticated Copernicus Statistical API proxy.
 *
 * New isolated Worker. Do not replace existing production Workers until the
 * provider integration tests and deployment checklist pass.
 *
 * Required Cloudflare secrets:
 *   COPERNICUS_CLIENT_ID
 *   COPERNICUS_CLIENT_SECRET
 *   SUPABASE_PUBLISHABLE_KEY
 *
 * Required Worker vars:
 *   SUPABASE_URL
 *   AUTHORIZED_USER_ID
 *   ALLOWED_ORIGINS (comma-separated exact origins)
 *
 * The Worker intentionally returns interval statistics. It does not claim
 * that a P1D/P5D interval is an individual product acquisition.
 */

const TOKEN_URL =
  "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token";
const STATS_URL = "https://sh.dataspace.copernicus.eu/statistics/v1";
const VERSION = "SDA-EO-PROXY-0.1.0";
const MAX_BODY_BYTES = 1_000_000;
const MAX_RANGE_DAYS = 365;
const UPSTREAM_TIMEOUT_MS = 45_000;
const AUTH_TIMEOUT_MS = 8_000;

let tokenCache = { token: null, expiresAt: 0 };

class HttpError extends Error {
  constructor(message, status = 400, code = "BAD_REQUEST") {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
  }
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...headers,
    },
  });
}

function allowedOrigins(env) {
  return (env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function corsFor(request, env) {
  const origin = request.headers.get("Origin");
  const allowed = allowedOrigins(env);
  if (!origin) return {};
  if (!allowed.length || !allowed.includes(origin)) {
    throw new HttpError("Origin is not allowed.", 403, "ORIGIN_FORBIDDEN");
  }
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "Content-Type, Authorization",
    "access-control-max-age": "86400",
    "vary": "Origin",
  };
}

async function fetchTextWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const text = await response.text();
    return { response, text };
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new HttpError("Upstream request timed out.", 504, "UPSTREAM_TIMEOUT");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function readLimitedJson(request) {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > MAX_BODY_BYTES) {
    throw new HttpError("Request body exceeds the 1 MB limit.", 413, "BODY_TOO_LARGE");
  }
  if (!request.body) throw new HttpError("A JSON request body is required.");
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new HttpError("Request body exceeds the 1 MB limit.", 413, "BODY_TOO_LARGE");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new HttpError("Request body must be valid JSON.");
  }
}

function bearerToken(request) {
  const header = request.headers.get("Authorization") || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) throw new HttpError("A valid Supabase access token is required.", 401, "AUTH_REQUIRED");
  return match[1];
}

async function authenticate(request, env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY || !env.AUTHORIZED_USER_ID) {
    throw new HttpError("Worker authentication is not configured.", 503, "AUTH_NOT_CONFIGURED");
  }
  const token = bearerToken(request);
  const { response, text } = await fetchTextWithTimeout(
    `${env.SUPABASE_URL.replace(/\/$/, "")}/auth/v1/user`,
    {
      method: "GET",
      headers: {
        apikey: env.SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
    },
    AUTH_TIMEOUT_MS,
  );
  if (!response.ok) throw new HttpError("Supabase session is invalid or expired.", 401, "AUTH_INVALID");
  let user;
  try { user = JSON.parse(text); } catch { throw new HttpError("Supabase authentication response was invalid.", 502, "AUTH_UPSTREAM_INVALID"); }
  if (user?.id !== env.AUTHORIZED_USER_ID) {
    throw new HttpError("This account is not authorized to use the audit connector.", 403, "USER_FORBIDDEN");
  }
  return { userId: user.id };
}

async function copernicusToken(env) {
  const now = Date.now();
  if (tokenCache.token && tokenCache.expiresAt > now + 60_000) return tokenCache.token;
  if (!env.COPERNICUS_CLIENT_ID || !env.COPERNICUS_CLIENT_SECRET) {
    throw new HttpError("Copernicus credentials are not configured.", 503, "PROVIDER_NOT_CONFIGURED");
  }
  const form = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: env.COPERNICUS_CLIENT_ID,
    client_secret: env.COPERNICUS_CLIENT_SECRET,
  });
  const { response, text } = await fetchTextWithTimeout(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  }, AUTH_TIMEOUT_MS);
  let payload = {};
  try { payload = JSON.parse(text); } catch {}
  if (!response.ok || !payload.access_token) {
    throw new HttpError("Copernicus authentication failed.", 502, "PROVIDER_AUTH_FAILED");
  }
  const expiresIn = Number(payload.expires_in || 300);
  tokenCache = {
    token: payload.access_token,
    expiresAt: now + Math.max(60, expiresIn) * 1000,
  };
  return tokenCache.token;
}

function validateGeometryAndBounds(bounds) {
  if (!bounds || !bounds.geometry || !bounds.bbox) {
    throw new HttpError("A complete polygon geometry and its bbox are required.");
  }
  const type = bounds.geometry.type;
  if (!["Polygon", "MultiPolygon"].includes(type)) {
    throw new HttpError("Only Polygon and MultiPolygon geometries are accepted.");
  }
  if (!Array.isArray(bounds.bbox) || bounds.bbox.length !== 4 ||
      !bounds.bbox.every(Number.isFinite)) {
    throw new HttpError("bbox must contain four finite coordinates.");
  }
  const [minX, minY, maxX, maxY] = bounds.bbox;
  if (minX < -180 || maxX > 180 || minY < -90 || maxY > 90 ||
      minX >= maxX || minY >= maxY) {
    throw new HttpError("bbox must be a valid CRS84 longitude/latitude extent.");
  }
  const crs = bounds.properties?.crs;
  if (crs && crs !== "http://www.opengis.net/def/crs/OGC/1.3/CRS84") {
    throw new HttpError("Only CRS84 longitude/latitude geometries are accepted.");
  }
  const rings = type === "Polygon" ? bounds.geometry.coordinates : bounds.geometry.coordinates?.flat();
  if (!Array.isArray(rings) || !rings.length) throw new HttpError("Polygon coordinate rings are missing.");
  let vertexCount = 0;
  const positions = [];
  for (const ring of rings) {
    if (!Array.isArray(ring) || ring.length < 4) throw new HttpError("Every polygon ring must contain at least four positions.");
    const normalized = ring.map((position) => {
      if (!Array.isArray(position) || position.length < 2 ||
          !Number.isFinite(position[0]) || !Number.isFinite(position[1]) ||
          position[0] < -180 || position[0] > 180 || position[1] < -90 || position[1] > 90) {
        throw new HttpError("Polygon contains an invalid CRS84 coordinate.");
      }
      return [position[0], position[1]];
    });
    const first = normalized[0], last = normalized[normalized.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) throw new HttpError("Every polygon ring must be closed.");
    vertexCount += normalized.length;
    positions.push(...normalized);
  }
  if (vertexCount > 20000) throw new HttpError("Geometry exceeds the 20,000-vertex connector limit.");
  const xs = positions.map((p) => p[0]), ys = positions.map((p) => p[1]);
  const tolerance = 1e-6;
  if (Math.min(...xs) < minX - tolerance || Math.min(...ys) < minY - tolerance ||
      Math.max(...xs) > maxX + tolerance || Math.max(...ys) > maxY + tolerance) {
    throw new HttpError("bbox does not enclose the supplied polygon geometry.");
  }
}

function validateRange(timeRange) {
  const from = Date.parse(timeRange?.from || "");
  const to = Date.parse(timeRange?.to || "");
  if (!Number.isFinite(from) || !Number.isFinite(to) || from >= to) {
    throw new HttpError("A valid UTC timeRange.from and timeRange.to are required.");
  }
  if (to - from > MAX_RANGE_DAYS * 86_400_000) {
    throw new HttpError("Date range exceeds the 365-day connector limit.");
  }
}

function unwrapRequest(incoming) {
  return incoming?.request?.body || incoming?.body || incoming;
}

function validateStatsRequest(body, sensor) {
  if (!body || typeof body !== "object") throw new HttpError("A statistics request is required.");
  validateGeometryAndBounds(body.input?.bounds);
  if (!Array.isArray(body.input?.data) || body.input.data.length !== 1) {
    throw new HttpError("Exactly one satellite data source is required per request.");
  }
  const expected = sensor === "S1" ? "sentinel-1-grd" : "sentinel-2-l2a";
  if (body.input.data[0]?.type !== expected) {
    throw new HttpError(`This route accepts only ${expected}.`);
  }
  validateRange(body.aggregation?.timeRange);
  const interval = body.aggregation?.aggregationInterval?.of;
  if (!["P1D", "P5D"].includes(interval)) {
    throw new HttpError("aggregationInterval must be explicitly set to P1D or P5D.");
  }
  if (!Number.isFinite(body.aggregation.resx) || !Number.isFinite(body.aggregation.resy) ||
      body.aggregation.resx <= 0 || body.aggregation.resy <= 0) {
    throw new HttpError("Positive resx and resy values are required.");
  }
  return body;
}

const S1_EVALSCRIPT = `//VERSION=3
function setup() {
  return {
    input: [{ bands: ["VV", "VH", "dataMask"], units: ["LINEAR_POWER", "LINEAR_POWER", "DN"] }],
    output: [
      { id: "vvDb", bands: 1, sampleType: "FLOAT32" },
      { id: "vhDb", bands: 1, sampleType: "FLOAT32" },
      { id: "differenceDb", bands: 1, sampleType: "FLOAT32" },
      { id: "dataMask", bands: 1 }
    ]
  };
}
function evaluatePixel(s) {
  if (s.dataMask === 0 || s.VV <= 0 || s.VH <= 0) {
    return { vvDb: [0], vhDb: [0], differenceDb: [0], dataMask: [0] };
  }
  var vv = 10 * Math.log(s.VV) / Math.LN10;
  var vh = 10 * Math.log(s.VH) / Math.LN10;
  return { vvDb: [vv], vhDb: [vh], differenceDb: [vv - vh], dataMask: [s.dataMask] };
}`;

const S2_EVALSCRIPT = `//VERSION=3
function setup() {
  return {
    input: [{
      bands: ["B02","B03","B04","B05","B08","B8A","B11","SCL","dataMask"],
      units: ["REFLECTANCE","REFLECTANCE","REFLECTANCE","REFLECTANCE","REFLECTANCE","REFLECTANCE","REFLECTANCE","DN","DN"]
    }],
    output: [
      { id: "ndvi", bands: 1, sampleType: "FLOAT32" },
      { id: "ndmi", bands: 1, sampleType: "FLOAT32" },
      { id: "ndre", bands: 1, sampleType: "FLOAT32" },
      { id: "evi", bands: 1, sampleType: "FLOAT32" },
      { id: "savi", bands: 1, sampleType: "FLOAT32" },
      { id: "ndwi", bands: 1, sampleType: "FLOAT32" },
      { id: "mndwi", bands: 1, sampleType: "FLOAT32" },
      { id: "dataMask", bands: 1 }
    ]
  };
}
function ratio(n, d) { return Math.abs(d) < 0.000001 ? 0 : n / d; }
function evaluatePixel(s) {
  var clear = s.dataMask === 1 && ![0,1,2,3,7,8,9,10,11].includes(s.SCL);
  if (!clear) return {
    ndvi:[0], ndmi:[0], ndre:[0], evi:[0], savi:[0], ndwi:[0], mndwi:[0], dataMask:[0]
  };
  var ndvi = ratio(s.B08-s.B04,s.B08+s.B04);
  var ndmi = ratio(s.B08-s.B11,s.B08+s.B11);
  var ndre = ratio(s.B8A-s.B05,s.B8A+s.B05);
  var evi = ratio(2.5*(s.B08-s.B04),s.B08+6*s.B04-7.5*s.B02+1);
  var savi = ratio(1.5*(s.B08-s.B04),s.B08+s.B04+0.5);
  var ndwi = ratio(s.B03-s.B08,s.B03+s.B08);
  var mndwi = ratio(s.B03-s.B11,s.B03+s.B11);
  return {ndvi:[ndvi],ndmi:[ndmi],ndre:[ndre],evi:[evi],savi:[savi],ndwi:[ndwi],mndwi:[mndwi],dataMask:[1]};
}`;

function buildProviderRequest(body, sensor) {
  const request = structuredClone(body);
  const source = request.input.data[0];
  if (sensor === "S1") {
    const direction = source.dataFilter?.orbitDirection;
    if (direction && !["ASCENDING", "DESCENDING"].includes(direction)) {
      throw new HttpError("Invalid Sentinel-1 orbitDirection.");
    }
    request.input.data = [{
      type: "sentinel-1-grd",
      dataFilter: {
        acquisitionMode: "IW",
        polarization: "DV",
        ...(direction ? { orbitDirection: direction } : {}),
      },
      processing: {
        backCoeff: "GAMMA0_TERRAIN",
        orthorectify: true,
      },
    }];
    request.aggregation.evalscript = S1_EVALSCRIPT;
  } else {
    request.input.data = [{
      type: "sentinel-2-l2a",
      dataFilter: {
        maxCloudCoverage: 100,
        mosaickingOrder: "leastCC",
      },
      processing: {
        upsampling: "NEAREST",
        downsampling: "NEAREST",
        harmonizeValues: true,
      },
    }];
    request.aggregation.evalscript = S2_EVALSCRIPT;
  }
  request.calculations = {
    default: { statistics: { default: { percentiles: { k: [10, 25, 50, 75, 90] } } } },
  };
  return request;
}

async function callStats(payload, env) {
  const token = await copernicusToken(env);
  const { response, text } = await fetchTextWithTimeout(STATS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify(payload),
  }, UPSTREAM_TIMEOUT_MS);

  let data;
  try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 2000) }; }
  if (!response.ok) {
    return {
      status: "UPSTREAM_ERROR",
      upstreamHttpStatus: response.status,
      data,
    };
  }
  return { status: "OK", upstreamHttpStatus: response.status, data };
}

export default {
  async fetch(request, env) {
    let cors = {};
    try {
      cors = corsFor(request, env);
      const url = new URL(request.url);
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

      if (request.method === "GET" && url.pathname === "/health") {
        return json({ ok: true, service: "Single Drainage Audit EO Connector", version: VERSION }, 200, cors);
      }

      if (request.method !== "POST") {
        return json({ error: "Method not allowed" }, 405, cors);
      }

      const route = url.pathname;
      const sensor = route === "/api/sentinel1" ? "S1" : route === "/api/sentinel2" ? "S2" : null;
      if (!sensor) return json({ error: "Not found" }, 404, cors);

      const principal = await authenticate(request, env);
      const incoming = await readLimitedJson(request);
      const body = validateStatsRequest(unwrapRequest(incoming), sensor);
      const payload = buildProviderRequest(body, sensor);
      const providerResult = await callStats(payload, env);

      return json({
        status: providerResult.status,
        provider: "copernicus-sentinel-hub",
        version: VERSION,
        requestId: crypto.randomUUID(),
        requestedBy: principal.userId,
        measuredAt: new Date().toISOString(),
        sensor,
        temporalSemantics: "STATISTICAL_INTERVAL_NOT_PRODUCT_ACQUISITION",
        orbitAttribution: sensor === "S1" ? "NOT_ESTABLISHED_BY_STATISTICAL_INTERVAL_ALONE" : null,
        upstreamHttpStatus: providerResult.upstreamHttpStatus,
        data: providerResult.data,
      }, providerResult.status === "OK" ? 200 : 502, cors);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      const code = error instanceof HttpError ? error.code : "INTERNAL_ERROR";
      const message = error instanceof HttpError ? error.message : "Unexpected connector error.";
      return json({ status: "ERROR", code, error: message, version: VERSION }, status, cors);
    }
  },
};
