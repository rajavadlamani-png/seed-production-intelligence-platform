import { createClient } from "npm:@supabase/supabase-js@2.95.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY") ?? "";
const CONNECTOR_URL = "https://anvora-eo-connector.raja-vadlamani.workers.dev/api/sentinel1";
const ODATA_PRODUCTS_URL = "https://catalogue.dataspace.copernicus.eu/odata/v1/Products";
const PROCESSING_VERSION = "S1-FIELD-APP-WORKER-KML-OR-GPS-POLYGON-1.1";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: CORS });
}
function validDate(value: unknown) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value + "T00:00:00Z"));
}
function finiteCoordinate(value: unknown, min: number, max: number) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}
function geometryCoordinatePairs(geometry: any) {
  const pairs: [number, number][] = [];
  const visit = (value: any) => {
    if (!Array.isArray(value)) return;
    if (value.length >= 2 && typeof value[0] === "number" && typeof value[1] === "number") {
      pairs.push([value[0], value[1]]);
      return;
    }
    value.forEach(visit);
  };
  visit(geometry?.coordinates);
  return pairs;
}
function geometryBbox(geometry: any) {
  const pairs = geometryCoordinatePairs(geometry);
  if (!pairs.length) throw new Error("The field boundary contains no usable coordinates.");
  const lons = pairs.map(p => p[0]), lats = pairs.map(p => p[1]);
  return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
}
async function resolveKmlBoundary(admin: any, field: any) {
  const { data, error } = await admin.rpc("resolve_s1_kml_boundary_for_beta_field", {
    p_field_record_id: field.id
  });
  if (data?.geometry_geojson && data?.boundary_version_id && data?.source_reference) {
    const geometry = data.geometry_geojson;
    if (!["Polygon", "MultiPolygon"].includes(String(geometry.type))) {
      throw new Error("The imported KML boundary is not a Polygon or MultiPolygon.");
    }
    const bbox = geometryBbox(geometry);
    return { ...data, source_type: "Uploaded KML", geometry: { ...geometry, bbox } };
  }

  // KML is optional when the field already has a GPS perimeter captured by the field app.
  const raw = Array.isArray(field?.record_data?.boundaryPoints) ? field.record_data.boundaryPoints : [];
  const points = raw.map((point: any) => ({
    lat: finiteCoordinate(point?.lat, -90, 90),
    lon: finiteCoordinate(point?.lon, -180, 180)
  })).filter((point: any) => point.lat !== null && point.lon !== null);
  const unique = new Set(points.map((point: any) => point.lon.toFixed(8) + "," + point.lat.toFixed(8)));
  if (points.length >= 3 && unique.size >= 3) {
    const ring = points.map((point: any) => [point.lon, point.lat]);
    if (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1]) ring.push([...ring[0]]);
    let twiceArea = 0;
    for (let i = 0; i < ring.length - 1; i++) twiceArea += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
    if (Math.abs(twiceArea) <= 1e-12) throw new Error("The saved GPS coordinate walk does not enclose a valid field area.");
    const geometry: any = { type: "Polygon", coordinates: [ring] };
    const bbox = geometryBbox(geometry);
    return {
      geometry_geojson: geometry,
      geometry: { ...geometry, bbox },
      boundary_version_id: null,
      field_code: field.field_no,
      source_reference: "Captured GPS perimeter",
      geometry_type: "ST_Polygon",
      geometry_srid: 4326,
      geometry_area_m2: null,
      geometry_vertex_count: points.length,
      reference_lat: (bbox[1] + bbox[3]) / 2,
      reference_lon: (bbox[0] + bbox[2]) / 2,
      source_type: "GPS coordinate walk"
    };
  }
  if (error) throw new Error("Could not resolve KML and no valid GPS coordinate walk is saved: " + error.message);
  throw new Error("No valid uploaded KML polygon or GPS coordinate walk was found for this field.");
}
async function fetchJson(url: string, init: RequestInit = {}, timeoutMs = 45000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const bodyText = await response.text();
    let body: any = {};
    try { body = bodyText ? JSON.parse(bodyText) : {}; }
    catch { body = { message: bodyText.slice(0, 400) }; }
    if (!response.ok) {
      throw new Error("HTTP " + response.status + ": " +
        String(body.error || body.message || body.detail || "Provider request failed").slice(0, 300));
    }
    return body;
  } catch (error) {
    if ((error as Error)?.name === "AbortError") throw new Error("Satellite provider request timed out.");
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
function attributeValue(item: any, name: string) {
  const attributes = Array.isArray(item?.Attributes) ? item.Attributes : [];
  const attribute = attributes.find((a: any) => String(a?.Name || "").toLowerCase() === name.toLowerCase());
  if (!attribute) return null;
  return attribute.Value ??
    attribute["OData.CSC.IntegerAttribute"]?.Value ??
    attribute["OData.CSC.StringAttribute"]?.Value ??
    attribute["OData.CSC.DoubleAttribute"]?.Value ??
    attribute["OData.CSC.DateTimeOffsetAttribute"]?.Value ?? null;
}
function itemOrbit(item: any) {
  const orbit = Number(attributeValue(item, "relativeOrbitNumber"));
  const rawDirection = String(attributeValue(item, "orbitDirection") ?? "").toUpperCase();
  const direction = rawDirection.includes("ASC") ? "ASCENDING" :
    rawDirection.includes("DESC") ? "DESCENDING" : "";
  if (!Number.isInteger(orbit) || orbit < 1 || orbit > 175 || !direction) return null;
  return { orbit, direction };
}
async function catalogItems(geometry: any, from: string, to: string) {
  // Catalogue discovery uses the KML polygon's bounding envelope because the
  // Copernicus OData Intersects filter is more interoperable with a simple
  // Polygon than a detailed MultiPolygon. This envelope is ONLY used to find
  // candidate scenes; the complete authoritative field geometry is still sent
  // unchanged to the Statistics API for every pixel statistic.
  const [minLon, minLat, maxLon, maxLat] = geometry.bbox;
  const catalogueWkt = "POLYGON((" +
    minLon + " " + minLat + "," +
    maxLon + " " + minLat + "," +
    maxLon + " " + maxLat + "," +
    minLon + " " + maxLat + "," +
    minLon + " " + minLat + "))";
  const filter = "Collection/Name eq 'SENTINEL-1' and contains(Name,'IW_GRDH') and contains(Name,'DV')" +
    " and OData.CSC.Intersects(area=geography'SRID=4326;" + catalogueWkt + "')" +
    " and ContentDate/Start ge " + from + "T00:00:00.000Z" +
    " and ContentDate/Start le " + to + "T23:59:59.999Z";
  const params = new URLSearchParams({
    "$filter": filter,
    "$expand": "Attributes",
    "$orderby": "ContentDate/Start asc",
    "$top": "1000"
  });
  let url: string | null = ODATA_PRODUCTS_URL + "?" + params.toString();
  const products: any[] = [];
  let pages = 0;
  while (url && pages < 5) {
    const body = await fetchJson(url, { headers: { "Accept": "application/json" } });
    if (Array.isArray(body.value)) products.push(...body.value);
    url = typeof body["@odata.nextLink"] === "string" ? body["@odata.nextLink"] : null;
    pages++;
  }
  if (!products.length) {
    throw new Error("Copernicus catalogue returned no Sentinel-1 IW dual-polarisation scenes intersecting the field's catalogue search envelope for the selected date range.");
  }
  const mapped = products.map((item: any) => {
    const orbit = itemOrbit(item);
    const acquiredAt = String(item?.ContentDate?.Start || "");
    const date = acquiredAt.slice(0, 10);
    if (!orbit || !validDate(date) || date < from || date > to) return null;
    return {
      id: String(item.Id || ""),
      name: String(item.Name || ""),
      acquiredAt,
      acquiredTo: String(item?.ContentDate?.End || ""),
      date,
      relativeOrbit: orbit.orbit,
      orbitDirection: orbit.direction,
      platform: String(item.Name || "").split("_")[0],
      collection: "SENTINEL-1"
    };
  }).filter((x: any) => x && x.id);
  if (!mapped.length) {
    throw new Error("Copernicus returned " + products.length + " candidate scene(s), but none contained usable relative-orbit and orbit-direction metadata.");
  }
  return mapped;
}
function chooseOrbit(items: any[], requestedOrbit: number | null, requestedDirection: string | null) {
  const filtered = items.filter(item =>
    (requestedOrbit === null || item.relativeOrbit === requestedOrbit) &&
    (!requestedDirection || item.orbitDirection === requestedDirection)
  );
  if (!filtered.length) throw new Error("No Sentinel-1 IW dual-polarisation acquisitions match this field, date range and orbit filter.");
  const counts = new Map<string, { orbit: number; direction: string; dates: Set<string> }>();
  filtered.forEach(item => {
    const key = item.relativeOrbit + "|" + item.orbitDirection;
    const old = counts.get(key) || { orbit: item.relativeOrbit, direction: item.orbitDirection, dates: new Set<string>() };
    old.dates.add(item.date);
    counts.set(key, old);
  });
  const options = [...counts.values()].map(x => ({ orbit: x.orbit, direction: x.direction, count: x.dates.size }))
    .sort((a, b) => b.count - a.count || a.orbit - b.orbit || a.direction.localeCompare(b.direction));
  const selected = options[0];
  const selectedItems = filtered.filter(item =>
    item.relativeOrbit === selected.orbit && item.orbitDirection === selected.direction
  );
  const byAcquisition = new Map<string, any[]>();
  selectedItems.forEach(item => {
    const key = item.date + "|" + item.platform;
    const group = byAcquisition.get(key) || [];
    group.push(item);
    byAcquisition.set(key, group);
  });
  const acquisitions = [...byAcquisition.values()].map(group => ({
    date: group[0].date,
    acquiredAt: group.map(x => x.acquiredAt).sort()[0],
    acquiredTo: group.map(x => x.acquiredTo).sort().slice(-1)[0],
    acquisitionId: group.map(x => x.id).sort().join("|"),
    itemIds: group.map(x => x.id).sort(),
    productNames: group.map(x => x.name).sort(),
    platform: group[0].platform
  })).sort((a, b) => a.acquiredAt.localeCompare(b.acquiredAt));
  for (let i = 0; i < acquisitions.length; i++) {
    const current = acquisitions[i];
    for (let j = 0; j < i; j++) {
      const previous = acquisitions[j];
      const overlaps = new Date(current.acquiredAt).getTime() <= new Date(previous.acquiredTo).getTime() &&
        new Date(previous.acquiredAt).getTime() <= new Date(current.acquiredTo).getTime();
      if (previous.platform !== current.platform && overlaps) {
        throw new Error("Catalogue acquisition windows for different Sentinel-1 platforms overlap. The Statistics API cannot isolate platform in this request, so extraction stopped to avoid mixed-platform observations.");
      }
    }
  }
  return { selected, options, acquisitions };
}
const EVALSCRIPT = `//VERSION=3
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
function medianFrom(stats: any) {
  const value = stats?.percentiles?.["50.0"] ?? stats?.percentiles?.["50"];
  return value === null || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value);
}
function statFor(outputs: any, outputId: string) {
  return outputs?.[outputId]?.bands?.B0?.stats ??
    outputs?.[outputId]?.bands?.default?.stats ??
    null;
}
async function requestStatistics(geometry: any, from: string, to: string) {
  // Keep this request contract aligned with beta/app.js, the working Field Application.
  // One Worker request covers the selected date range; the full KML polygon is retained.
  const fromTime = new Date(from + "T00:00:00.000Z");
  const toTime = new Date(to + "T23:59:59.999Z");
  const lat = (geometry.bbox[1] + geometry.bbox[3]) / 2;
  const resx = 10 / (111320 * Math.max(0.01, Math.cos(lat * Math.PI / 180)));
  const resy = 10 / 110574;
  const evalscript = `//VERSION=3
function setup() {
  return {
    input: [{ bands: ["VV", "VH", "dataMask"] }],
    output: [
      { id: "backscatter", bands: 2, sampleType: "FLOAT32" },
      { id: "dataMask", bands: 1 }
    ]
  };
}
function evaluatePixel(samples) {
  return { backscatter: [samples.VV, samples.VH], dataMask: [samples.dataMask] };
}`;
  const payload = {
    operation: "sentinel1-statistics",
    input: {
      bounds: {
        bbox: geometry.bbox,
        geometry,
        properties: { crs: "http://www.opengis.net/def/crs/OGC/1.3/CRS84" }
      },
      data: [{
        type: "sentinel-1-grd",
        dataFilter: {},
        processing: { orthorectify: true, backCoeff: "GAMMA0_TERRAIN" }
      }]
    },
    aggregation: {
      timeRange: { from: fromTime.toISOString(), to: toTime.toISOString() },
      aggregationInterval: { of: "P1D" },
      evalscript,
      resx,
      resy
    },
    calculations: {
      default: { statistics: { default: { percentiles: { k: [10, 50, 90] } } } }
    },
    providerEndpoint: "https://sh.dataspace.copernicus.eu/statistics/v1",
    requestedAt: new Date().toISOString(),
    clientVersion: "SEED-PRODUCTION-MONITOR-EO-0.1"
  };
  const response = await fetchJson(CONNECTOR_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Accept": "application/json" },
    body: JSON.stringify(payload)
  }, 90000);
  return { request: payload, response };
}
function linearPowerToDb(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? 10 * Math.log10(n) : null;
}
function backscatterBandStats(interval: any, band: "B0" | "B1") {
  return interval?.outputs?.backscatter?.bands?.[band]?.stats ??
    interval?.outputs?.backscatter?.bands?.[band] ?? null;
}

async function processField(admin: any, field: any, from: string, to: string,
  requestedOrbit: number | null, requestedDirection: string | null) {
  const boundary = await resolveKmlBoundary(admin, field);
  const geometry = boundary.geometry;
  const center = {
    lat: Number(boundary.reference_lat),
    lon: Number(boundary.reference_lon),
    method: boundary.source_type + " polygon bounding-box centre (reference only; not used for extraction)"
  };
  if (!Number.isFinite(center.lat) || !Number.isFinite(center.lon)) {
    throw new Error("The field boundary polygon has no valid point-on-surface reference coordinate.");
  }

  // Retain catalogue metadata for the existing orbit controls, but make only ONE
  // Sentinel-1 statistics request using the exact request pattern proven in beta/app.js.
  const items = await catalogItems(geometry, from, to);
  const chosen = chooseOrbit(items, requestedOrbit, requestedDirection);
  const statsResult = await requestStatistics(geometry, from, to);
  const statsResponse = statsResult.response;
  if (statsResponse?.status && statsResponse.status !== "OK") {
    throw new Error("ANVORA Worker returned status " + String(statsResponse.status) + ".");
  }
  const intervals = Array.isArray(statsResponse?.data?.data) ? statsResponse.data.data : [];
  if (!intervals.length) {
    throw new Error("ANVORA Worker returned HTTP success but no Sentinel-1 observation intervals for this field and date range.");
  }

  const selectedByDate = new Map<string, any[]>();
  chosen.acquisitions.forEach((acquisition: any) => {
    const list = selectedByDate.get(acquisition.date) || [];
    list.push(acquisition);
    selectedByDate.set(acquisition.date, list);
  });
  const rows: any[] = [];
  const missingDates: string[] = [];
  const seenDates = new Set<string>();
  for (const interval of intervals) {
    const intervalStart = String(interval?.interval?.from || "");
    const date = intervalStart.slice(0, 10);
    if (!validDate(date) || date < from || date > to) continue;
    const candidates = selectedByDate.get(date) || [];
    if (!candidates.length) continue;
    if (candidates.length > 1) {
      throw new Error("More than one Sentinel-1 catalogue acquisition maps to " + date + "; refusing to attribute a daily Worker interval to a single orbit/platform.");
    }
    const acquisition = candidates[0];
    if (seenDates.has(date)) {
      throw new Error("ANVORA Worker returned duplicate daily intervals for " + date + "; refusing to create duplicate observations.");
    }
    seenDates.add(date);

    const vvStats = backscatterBandStats(interval, "B0");
    const vhStats = backscatterBandStats(interval, "B1");
    const vvLinearMedian = vvStats?.percentiles?.["50.0"] ?? vvStats?.percentiles?.["50"];
    const vhLinearMedian = vhStats?.percentiles?.["50.0"] ?? vhStats?.percentiles?.["50"];
    const vv = linearPowerToDb(vvLinearMedian);
    const vh = linearPowerToDb(vhLinearMedian);
    const diff = vv === null || vh === null ? null : vv - vh;
    const geometryPixelCountRaw = statsResponse?.data?.geometryPixelCount ??
      statsResponse?.geometryPixel_count ?? statsResponse?.geometry_pixel_count ??
      statsResponse?.data?.geometry_pixel_count ?? null;
    const geometryPixelCount = geometryPixelCountRaw === null || geometryPixelCountRaw === undefined
      ? null : Number(geometryPixelCountRaw);
    const sampleCount = Number(vvStats?.sampleCount);
    const noDataCount = Number(vvStats?.noDataCount);
    const countsValid = geometryPixelCount !== null && Number.isFinite(geometryPixelCount) &&
      geometryPixelCount > 0 && Number.isFinite(sampleCount) && Number.isFinite(noDataCount) &&
      sampleCount >= noDataCount && noDataCount >= 0;
    if (!countsValid) {
      throw new Error("ANVORA Worker response did not contain consistent geometryPixelCount, sampleCount and noDataCount values for " + date + ".");
    }
    const pixelCount = Math.max(0, sampleCount - noDataCount);
    if (pixelCount > geometryPixelCount) {
      throw new Error("Valid pixel count exceeds the polygon geometry pixel count for " + date + ".");
    }
    if (vv === null || vh === null || diff === null || pixelCount < 1) {
      missingDates.push(date);
      continue;
    }
    rows.push({
      company_id: field.company_id,
      field_record_id: field.id,
      field_no: field.field_no,
      acquisition_id: acquisition.acquisitionId,
      acquired_at: intervalStart,
      relative_orbit: chosen.selected.orbit,
      orbit_direction: chosen.selected.direction,
      vv_db: Number(vv.toFixed(4)),
      vh_db: Number(vh.toFixed(4)),
      vv_minus_vh_db: Number(diff.toFixed(4)),
      pixel_count: pixelCount,
      buffer_m: 0,
      center_lat: center.lat,
      center_lon: center.lon,
      center_method: center.method,
      processing_version: "S1-FIELD-APP-WORKER-KML-OR-GPS-POLYGON-1.1",
      source_metadata: {
        collection: "sentinel-1-grd",
        instrument_mode: "IW",
        polarisation: ["VV", "VH"],
        backscatter_coefficient: "Gamma0 terrain-corrected",
        units: "dB",
        source_units: "linear power; converted to dB using 10*log10(provider median)",
        item_ids: acquisition.itemIds,
        product_names: acquisition.productNames,
        platform: acquisition.platform,
        acquisition_date: date,
        statistics: "50th percentile of valid pixels within the complete field boundary polygon; provider daily interval from Field Application request contract",
        geometry_method: "full_field_boundary_polygon",
        boundary_version_id: boundary.boundary_version_id,
        boundary_source: boundary.source_type,
        field_code: boundary.field_code,
        source_reference: boundary.source_reference,
        geometry_type: boundary.geometry_type,
        geometry_srid: boundary.geometry_srid,
        geometry_area_m2: boundary.geometry_area_m2 === null || boundary.geometry_area_m2 === undefined ? null : Number(boundary.geometry_area_m2),
        geometry_vertex_count: Number(boundary.geometry_vertex_count),
        boundary_geojson: boundary.geometry_geojson,
        statistics_time_range: { from: intervalStart, to: String(interval?.interval?.to || "") },
        geometry_pixel_count: geometryPixelCount,
        sample_count: sampleCount,
        no_data_count: noDataCount,
        valid_pixel_count: pixelCount,
        valid_coverage_pct: Number((pixelCount / geometryPixelCount * 100).toFixed(2)),
        catalog_relative_orbit: chosen.selected.orbit,
        catalog_orbit_direction: chosen.selected.direction,
        worker_provider: statsResponse?.provider || null,
        worker_measured_at: statsResponse?.measuredAt || null,
        worker_elapsed_ms: statsResponse?.elapsedMs ?? null
      }
    });
  }
  const matchedDates = new Set(rows.map(row => row.acquired_at.slice(0, 10)));
  chosen.acquisitions.forEach((acquisition: any) => {
    if (!matchedDates.has(acquisition.date) && !missingDates.includes(acquisition.date)) missingDates.push(acquisition.date);
  });
  if (!rows.length) {
    throw new Error("ANVORA Worker returned " + intervals.length + " interval(s), but none could be matched to the selected Copernicus catalogue orbit/date metadata with valid pixel statistics.");
  }

  // Drainage Audit is deliberately non-persistent: observations are returned to the authenticated browser only.
  return {
    fieldId: field.id,
    fieldNo: field.field_no,
    center: { latitude: center.lat, longitude: center.lon, method: center.method },
    bufferM: 0,
    footprintMethod: "full_field_boundary_polygon",
    boundary: {
      boundaryVersionId: boundary.boundary_version_id,
      boundarySource: boundary.source_type,
      fieldCode: boundary.field_code,
      sourceReference: boundary.source_reference,
      geometryType: boundary.geometry_type,
      geometrySrid: boundary.geometry_srid,
      areaM2: boundary.geometry_area_m2 === null || boundary.geometry_area_m2 === undefined ? null : Number(boundary.geometry_area_m2),
      vertexCount: Number(boundary.geometry_vertex_count)
    },
    boundaryGeoJSON: boundary.geometry_geojson,
    sentinel1Request: statsResult.request,
    sentinel1ProviderResponse: statsResponse,
    sentinel1RequestedAt: statsResult.request.requestedAt,
    sentinel1MeasuredAt: statsResponse?.measuredAt || null,
    sentinel1ProviderTimestamp: statsResponse?.timestamp || null,
    orbit: chosen.selected.orbit,
    orbitDirection: chosen.selected.direction,
    orbitOptions: chosen.options,
    acquisitionCount: chosen.acquisitions.length,
    observationCount: rows.length,
    missingDates,
    worker: {
      provider: statsResponse?.provider || null,
      status: statsResponse?.status || null,
      measuredAt: statsResponse?.measuredAt || statsResponse?.requestedAt || null,
      elapsedMs: statsResponse?.elapsedMs ?? null,
      intervalCount: intervals.length
    },
    observations: rows.map(row => ({
      acquisitionId: row.acquisition_id,
      date: row.acquired_at.slice(0, 10),
      acquiredAt: row.acquired_at,
      relativeOrbit: row.relative_orbit,
      orbitDirection: row.orbit_direction,
      vvDb: row.vv_db,
      vhDb: row.vh_db,
      vvMinusVhDb: row.vv_minus_vh_db,
      pixelCount: row.pixel_count,
      geometryPixelCount: row.source_metadata.geometry_pixel_count,
      validCoveragePct: row.source_metadata.valid_coverage_pct
    }))
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  if (!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY) return json({ error: "Supabase server configuration is incomplete." }, 500);

  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return json({ error: "Sign in to run backscatter analysis." }, 401);
  const authClient = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: authData, error: authError } = await authClient.auth.getUser();
  if (authError || !authData?.user) return json({ error: "Your session is invalid or expired. Sign in again." }, 401);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Request body must be valid JSON." }, 400); }
  const fieldIds = Array.isArray(body.fieldIds) ? [...new Set(body.fieldIds.map(String))] : [];
  const from = body.from, to = body.to;
  const bufferM = Number(body.bufferM ?? 0);
  const requestedOrbit = body.relativeOrbit === null || body.relativeOrbit === undefined || body.relativeOrbit === "" ? null : Number(body.relativeOrbit);
  const requestedDirection = body.orbitDirection === "ASCENDING" || body.orbitDirection === "DESCENDING" ? body.orbitDirection : null;
  if (!fieldIds.length || fieldIds.length > 5) return json({ error: "Select between one and five fields." }, 400);
  if (!validDate(from) || !validDate(to) || from > to) return json({ error: "Choose a valid date range." }, 400);
  if ((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000 > 365) return json({ error: "The date range cannot exceed 365 days." }, 400);
  if (bufferM !== 0) return json({ error: "This processing version extracts only from the complete field boundary polygon; circular buffers are not supported." }, 400);
  if (requestedOrbit !== null && (!Number.isInteger(requestedOrbit) || requestedOrbit < 1 || requestedOrbit > 175)) return json({ error: "Relative orbit must be an integer from 1 to 175." }, 400);

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: memberships, error: membershipError } = await admin.from("company_memberships")
    .select("company_id").eq("user_id", authData.user.id).eq("status", "active");
  if (membershipError) return json({ error: "Could not verify company access." }, 500);
  const companyIds = [...new Set((memberships || []).map((m: any) => m.company_id))];
  if (!companyIds.length) return json({ error: "Your account has no active company membership." }, 403);

  const { data: fields, error: fieldError } = await admin.from("beta_field_records")
    .select("id,company_id,field_no,record_data").in("id", fieldIds);
  if (fieldError) return json({ error: "Could not load the selected field records." }, 500);
  if (!fields || fields.length !== fieldIds.length || fields.some((f: any) => !companyIds.includes(f.company_id))) {
    return json({ error: "One or more selected fields are unavailable in your company workspace." }, 403);
  }
  const companySet = new Set(fields.map((f: any) => f.company_id));
  if (companySet.size !== 1) return json({ error: "Select fields from one company workspace at a time." }, 400);
  const nonPaddy = fields.filter((f: any) => !/paddy|rice/i.test(String(f.record_data?.crop || "")));
  if (nonPaddy.length) return json({ error: "This screening view is currently limited to Paddy/Rice field records." }, 400);

  const results: any[] = [];
  const errors: any[] = [];
  for (const field of fields) {
    try {
      results.push(await processField(admin, field, from, to, requestedOrbit, requestedDirection));
    } catch (error) {
      const message = String((error as Error)?.message || error).slice(0, 500);
      console.error("Sentinel-1 field extraction failed", { fieldNo: field.field_no, fieldId: field.id, error: message });
      errors.push({ fieldNo: field.field_no, error: message });
    }
  }
  if (!results.length) return json({ error: "Backscatter analysis could not be completed for the selected fields.", details: errors }, 502);
  return json({
    ok: true,
    from,
    to,
    bufferM: 0,
    footprintMethod: "full_field_boundary_polygon",
    processingVersion: PROCESSING_VERSION,
    fields: results,
    errors,
    note: "Screening view only. Backscatter trends are not soil moisture and do not confirm a drainage event on their own."
  });
});
