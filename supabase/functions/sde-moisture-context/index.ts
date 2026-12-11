import { createClient } from "npm:@supabase/supabase-js@2.95.0";

const URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY") ?? "";
const ADMIN = "3ea28d32-2c4c-4a95-8918-d80c71b0234a";
const VERSION = "SDE-ERA5-LAND-HISTORICAL-0.1.0";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: CORS });
const validDate = (value: unknown) => { if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false; const d = new Date(value + "T00:00:00Z"); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value; };
async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(v => v.toString(16).padStart(2, "0")).join("");
}
function polygonPoint(geometry: any) {
  if (!geometry || !["Polygon", "MultiPolygon"].includes(geometry.type)) throw new Error("Registered field boundary is not polygonal.");
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  const ring = polygons?.[0]?.[0];
  if (!Array.isArray(ring) || ring.length < 4) throw new Error("Registered boundary has no usable exterior ring.");
  let area = 0, cx = 0, cy = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i], b = ring[i + 1];
    const cross = Number(a[0]) * Number(b[1]) - Number(b[0]) * Number(a[1]);
    area += cross; cx += (Number(a[0]) + Number(b[0])) * cross; cy += (Number(a[1]) + Number(b[1])) * cross;
  }
  if (Math.abs(area) < 1e-12) throw new Error("Boundary centroid could not be calculated.");
  return { latitude: Number((cy / (3 * area)).toFixed(2)), longitude: Number((cx / (3 * area)).toFixed(2)) };
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  if (!URL || !ANON || !SERVICE) return json({ error: "SDE server configuration is incomplete." }, 500);
  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return json({ error: "Sign in required." }, 401);
  const auth = createClient(URL, ANON, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await auth.auth.getUser();
  if (authError || !authData?.user) return json({ error: "Session invalid or expired." }, 401);
  if (authData.user.id !== ADMIN) return json({ error: "Not authorized for SDE." }, 403);
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON." }, 400); }
  const eventId = String(body.eventId || "");
  const from = String(body.from || "");
  const to = String(body.to || "");
  const runId = body.runId ? String(body.runId) : null;
  if (!eventId || !validDate(from) || !validDate(to) || from > to) return json({ error: "eventId and valid start/end dates are required." }, 400);
  const todayIst = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  if (to > todayIst) return json({ error: "Historical archive end date cannot be later than today (Asia/Kolkata)." }, 400);
  if ((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000 > 365) return json({ error: "Historical window cannot exceed 365 days." }, 400);

  const admin = createClient(URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: event, error: eventError } = await admin.from("audit_sde_events")
    .select("id,field_id,boundary_id,reported_sde_date,event_ref").eq("id", eventId).maybeSingle();
  if (eventError || !event) return json({ error: "SDE event not found." }, 404);
  if (runId) {
    const { data: run, error: runError } = await admin.from("audit_runs").select("id,field_id").eq("id", runId).maybeSingle();
    if (runError || !run || run.field_id !== event.field_id) return json({ error: "Selected audit run does not belong to this SDE field." }, 422);
  }
  let boundary: any = null;
  if (event.boundary_id) {
    const result = await admin.from("audit_boundaries").select("id,version_no,geometry_geojson,source_sha256").eq("id", event.boundary_id).maybeSingle();
    boundary = result.data;
  }
  if (!boundary) {
    const result = await admin.from("audit_boundaries").select("id,version_no,geometry_geojson,source_sha256").eq("field_id", event.field_id).order("version_no", { ascending: false }).limit(1).maybeSingle();
    boundary = result.data;
  }
  if (!boundary) return json({ error: "No registered field boundary is available for this event." }, 422);
  try {
    const point = polygonPoint(boundary.geometry_geojson);
    const soilParams = new URLSearchParams({
      latitude: String(point.latitude), longitude: String(point.longitude),
      start_date: from, end_date: to, daily: "soil_moisture_7_to_28cm_mean",
      models: "era5_land", timezone: "Asia/Kolkata"
    });
    const rainfallParams = new URLSearchParams({
      latitude: String(point.latitude), longitude: String(point.longitude),
      start_date: from, end_date: to, daily: "precipitation_sum",
      models: "era5", timezone: "Asia/Kolkata"
    });
    const fetchArchive = async (params: URLSearchParams, label: string) => {
      const requestUrl = "https://archive-api.open-meteo.com/v1/archive?" + params.toString();
      const response = await fetch(requestUrl, { headers: { Accept: "application/json" } });
      const responseText = await response.text();
      let payload: any;
      try { payload = responseText ? JSON.parse(responseText) : {}; } catch { throw new Error(label + " archive returned invalid JSON."); }
      if (!response.ok) throw new Error(label + " archive API HTTP " + response.status + ": " + String(payload.reason || payload.error || "request failed").slice(0, 300));
      return { payload, requestUrl, params: Object.fromEntries(params.entries()) };
    };
    // ERA5-Land supplies the requested soil-moisture variable but not precipitation.
    // Retrieve precipitation from ERA5 separately and preserve each dataset's provenance.
    const [soilResult, rainfallResult] = await Promise.all([
      fetchArchive(soilParams, "ERA5-Land soil-moisture"),
      fetchArchive(rainfallParams, "ERA5 precipitation")
    ]);
    const soilData = soilResult.payload;
    const rainfallData = rainfallResult.payload;
    const dates: string[] = soilData?.daily?.time || [];
    const values: any[] = soilData?.daily?.soil_moisture_7_to_28cm_mean || [];
    const rainfallDates: string[] = rainfallData?.daily?.time || [];
    const rainfallValues: any[] = rainfallData?.daily?.precipitation_sum || [];
    if (!dates.length || dates.length !== values.length) throw new Error("ERA5-Land archive did not return a complete daily soil-moisture series.");
    if (!rainfallDates.length || rainfallDates.length !== rainfallValues.length) throw new Error("ERA5 archive did not return a complete daily precipitation series.");
    const rainfallByDate = new Map(rainfallDates.map((date, i) => [date, rainfallValues[i]]));
    const observations = dates.map((date, i) => {
      const soilValue = values[i];
      const rainValue = rainfallByDate.get(date);
      return {
        date, value_m3_m3: soilValue === null || soilValue === undefined ? null : Number(soilValue),
        rainfall_mm: rainValue === null || rainValue === undefined ? null : Number(rainValue)
      };
    }).filter(row => row.value_m3_m3 === null || (Number.isFinite(row.value_m3_m3) && row.value_m3_m3 >= 0 && row.value_m3_m3 <= 1));
    const raw = JSON.stringify({ era5_land_soil_moisture: soilData, era5_precipitation: rainfallData });
    const hash = await sha256(raw);
    const metadata = {
      request: { provider: "Open-Meteo", endpoint: "archive-api.open-meteo.com/v1/archive", params: { soil_moisture: soilResult.params, precipitation: rainfallResult.params } },
      returned_grid: {
        soil_moisture: { latitude: soilData.latitude, longitude: soilData.longitude, elevation: soilData.elevation, timezone: soilData.timezone },
        precipitation: { latitude: rainfallData.latitude, longitude: rainfallData.longitude, elevation: rainfallData.elevation, timezone: rainfallData.timezone }
      },
      daily_units: { soil_moisture: soilData.daily_units || {}, precipitation: rainfallData.daily_units || {} },
      response_hash_basis: "SHA-256 of JSON.stringify({era5_land_soil_moisture: parsed ERA5-Land response, era5_precipitation: parsed ERA5 response})",
      rainfall: {
        provider: "Open-Meteo", product: "ERA5 Historical Archive", model: "era5",
        variable: "precipitation_sum", units: rainfallData.daily_units?.precipitation_sum || "mm",
        spatial_support: "ERA5 gridded reference at the returned ERA5 grid coordinate; approximately 0.25 degree resolution, not field-gauge measured or polygon-average"
      },
      boundary: { id: boundary.id, version_no: boundary.version_no, sha256: boundary.source_sha256 },
      spatial_support: "Soil moisture: ERA5-Land gridded reference at centroid of the first polygon exterior ring rounded to 0.01 degree; approximately 0.1 degree resolution, not full MultiPolygon area-weighted, not polygon-average and not field-measured. Precipitation: separately retrieved ERA5 gridded reference at its returned grid coordinate; approximately 0.25 degree resolution.",
      temporal_support: "Daily historical archive; Asia/Kolkata timezone",
      calibration_note: "ERA5-Land soil moisture and ERA5 precipitation are separate model-derived gridded references at different native spatial resolutions. Neither is field-measured. ERA5-Land is not independent ground-truth validation for any Sentinel-1 model calibrated against the same series."
    };
    const { data: saved, error: saveError } = await admin.from("audit_sde_moisture_extractions").insert({
      sde_event_id: event.id, run_id: runId, field_id: event.field_id, boundary_id: boundary.id,
      requested_by: authData.user.id,
      requested_start: from, requested_end: to, provider: "Open-Meteo", product: "ERA5-Land Historical Archive",
      variable: "soil_moisture_7_to_28cm_mean", depth_interval: "7–28 cm", units: soilData.daily_units?.soil_moisture_7_to_28cm_mean || "m³/m³",
      latitude: point.latitude, longitude: point.longitude, spatial_support: metadata.spatial_support,
      observation_count: observations.length, observations, source_metadata: metadata,
      response_sha256: hash, processing_version: VERSION
    }).select("id,retrieved_at,observation_count,response_sha256").single();
    if (saveError) throw new Error("Could not persist historical soil-moisture extraction: " + saveError.message);
    await admin.from("audit_event_log").insert({
      event_type: "SDE_MOISTURE_CONTEXT_EXTRACTED", entity_type: "audit_sde_event", entity_id: event.id,
      actor_id: authData.user.id, details: { extraction_id: saved.id, run_id: runId, from, to, response_sha256: hash, observation_count: observations.length }
    });
    return json({
      ok: true, eventRef: event.event_ref, extractionId: saved.id, runId,
      source: "Open-Meteo ERA5-Land Historical Archive",
      variable: "soil_moisture_7_to_28cm_mean", depth: "7–28 cm",
      units: soilData.daily_units?.soil_moisture_7_to_28cm_mean || "m³/m³",
      spatialSupport: metadata.spatial_support, observations,
      retrievedAt: saved.retrieved_at, responseSha256: hash, metadata,
      scientificStatus: "CONTEXT_ONLY",
      note: "Soil moisture is an ERA5-Land model-derived reference (approximately 0.1° grid); precipitation is separately retrieved from ERA5 (approximately 0.25° grid). Neither is field-measured, polygon-average, or proof of ponding or drainage."
    });
  } catch (error) {
    return json({ error: String((error as Error)?.message || error).slice(0, 700) }, 502);
  }
});
