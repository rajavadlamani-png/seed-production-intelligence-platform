import { createClient } from "npm:@supabase/supabase-js@2.95.0";
import { fromUrl } from "npm:geotiff@2.1.3";
import { area } from "npm:@turf/area@7.2.0";
import { feature, featureCollection, polygon } from "npm:@turf/helpers@7.2.0";
import { intersect } from "npm:@turf/intersect@7.2.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
function keyring(name: string) {
  try { return JSON.parse(Deno.env.get(name) ?? "{}"); } catch { return {}; }
}
const PUBLISHABLE_KEYS = keyring("SUPABASE_PUBLISHABLE_KEYS");
const SECRET_KEYS = keyring("SUPABASE_SECRET_KEYS");
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ??
  Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? PUBLISHABLE_KEYS.default ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
  Deno.env.get("SUPABASE_SECRET_KEY") ?? SECRET_KEYS.default ?? "";
const ADMIN_UID = "3ea28d32-2c4c-4a95-8918-d80c71b0234a";
const REQUEST_ID = "fbf09d62-5863-48ed-b1fa-ba94047cfcb3";
const COLLECTION_ID = "oc_iso.10694.1995.mg.cm3";
const ITEM_ID = "oc_iso.10694.1995.mg.cm3_20200101_20221231";
const CATALOG_URL = "https://s3.eu-central-1.wasabisys.com/stac/openlandmap/catalog.json";
let resolvedItemUrl = "";
const MEAN_KEY = "oc_iso.10694.1995.mg.cm3_m_30m_b0cm..30cm";
const P16_KEY = "oc_iso.10694.1995.mg.cm3_p16_120m_b0cm..30cm";
const P84_KEY = "oc_iso.10694.1995.mg.cm3_p84_120m_b0cm..30cm";
const PROCESSING_VERSION = "SOC-OPENLANDMAP-0-30CM-AREA-WEIGHTED-PILOT-0.1.0";
const MIN_COVERAGE = 0.95;
const ALLOWED_ORIGIN = "https://rajavadlamani-png.github.io";

const corsHeaders = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin",
  "Content-Type": "application/json"
};
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}
function sha256(value: string) {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)).then((digest) =>
    [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("")
  );
}
function finite(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
function inspectGeometry(geometry: any) {
  if (!geometry || !["Polygon", "MultiPolygon"].includes(geometry.type) || !Array.isArray(geometry.coordinates)) {
    throw new Error("Registered boundary must be a Polygon or MultiPolygon.");
  }
  let count = 0;
  const walk = (v: any) => {
    if (!Array.isArray(v)) throw new Error("Invalid boundary coordinates.");
    if (v.length >= 2 && typeof v[0] === "number" && typeof v[1] === "number") {
      if (!Number.isFinite(v[0]) || !Number.isFinite(v[1]) || v[0] < -180 || v[0] > 180 || v[1] < -90 || v[1] > 90) {
        throw new Error("Boundary coordinates must be WGS84 longitude/latitude.");
      }
      count++;
      return;
    }
    for (const child of v) walk(child);
  };
  walk(geometry.coordinates);
  if (count < 4 || count > 10000) throw new Error("Boundary must contain 4 to 10,000 coordinate positions.");
  const xs: number[] = [], ys: number[] = [];
  const collect = (v: any) => {
    if (Array.isArray(v) && typeof v[0] === "number") { xs.push(v[0]); ys.push(v[1]); }
    else if (Array.isArray(v)) for (const child of v) collect(child);
  };
  collect(geometry.coordinates);
  const bbox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  if (!(bbox[0] < bbox[2] && bbox[1] < bbox[3]) || bbox[2] - bbox[0] > 1 || bbox[3] - bbox[1] > 1) {
    throw new Error("Boundary extent is invalid for this controlled pilot.");
  }
  return { bbox, vertices: count };
}
function getGdalMetadataNumber(image: any, name: string): number | null {
  const xml = String(image.getFileDirectory?.()?.GDAL_METADATA ?? "");
  const pattern = /<Item\b[^>]*name=["'](SCALE|OFFSET)["'][^>]*>([^<]+)<\/Item>/gi;
  for (const match of xml.matchAll(pattern)) {
    if (match[1].toUpperCase() === name.toUpperCase()) return finite(match[2].trim());
  }
  return null;
}
function getBandMetadata(asset: any, image: any) {
  const band = asset?.["raster:bands"]?.[0] ?? asset?.bands?.[0] ?? {};
  const scale = finite(band.scale) ?? getGdalMetadataNumber(image, "SCALE");
  const offset = finite(band.offset) ?? getGdalMetadataNumber(image, "OFFSET");
  const nodata = finite(band.nodata) ?? finite(image.getGDALNoData());
  if (scale === null || offset === null || nodata === null) {
    throw new Error("STAC raster-band or embedded GeoTIFF GDAL metadata must provide scale, offset and NoData. No raster-value assumptions will be applied.");
  }
  return { scale, offset, nodata, unit: band.unit ?? band.units ?? null, dataType: band.data_type ?? null };
}
function makePolygonCell(x0: number, y0: number, x1: number, y1: number) {
  const left = Math.min(x0, x1), right = Math.max(x0, x1);
  const bottom = Math.min(y0, y1), top = Math.max(y0, y1);
  return polygon([[[left, bottom], [right, bottom], [right, top], [left, top], [left, bottom]]]);
}
async function extractWeighted(asset: any, assetKey: string, geometry: any, bbox: number[]) {
  if (!asset || typeof asset.href !== "string" || !/^https:\/\//i.test(asset.href)) {
    throw new Error("The required STAC asset is missing or does not have an HTTPS URL: " + assetKey);
  }
  const tiff = await fromUrl(asset.href);
  const image = await tiff.getImage();
  const geoKeys = image.getGeoKeys?.() ?? {};
  const epsg = Number(geoKeys.GeographicTypeGeoKey ?? geoKeys.ProjectedCSTypeGeoKey ?? 0);
  if (epsg !== 4326) throw new Error("The raster is not explicitly EPSG:4326. This pilot will not reproject or guess a CRS.");
  if (image.getSamplesPerPixel() !== 1) throw new Error("Expected a single-band SOC raster.");
  const origin = image.getOrigin();
  const resolution = image.getResolution();
  const ox = Number(origin[0]), oy = Number(origin[1]), rx = Number(resolution[0]), ry = Number(resolution[1]);
  if (![ox, oy, rx, ry].every(Number.isFinite) || rx === 0 || ry === 0) {
    throw new Error("Raster georeferencing is incomplete or unsupported.");
  }
  const width = image.getWidth(), height = image.getHeight();
  const toCol = (x: number) => (x - ox) / rx;
  const toRow = (y: number) => (y - oy) / ry;
  const cols = [toCol(bbox[0]), toCol(bbox[2])];
  const rows = [toRow(bbox[1]), toRow(bbox[3])];
  const col0 = Math.max(0, Math.floor(Math.min(...cols)) - 1);
  const row0 = Math.max(0, Math.floor(Math.min(...rows)) - 1);
  const col1 = Math.min(width, Math.ceil(Math.max(...cols)) + 1);
  const row1 = Math.min(height, Math.ceil(Math.max(...rows)) + 1);
  if (col0 >= col1 || row0 >= row1) throw new Error("The field boundary does not overlap the selected raster.");
  const values: any = await image.readRasters({ window: [col0, row0, col1, row1], interleave: true });
  const meta = getBandMetadata(asset, image);
  const fieldFeature = feature(geometry as any);
  const fieldAreaM2 = area(fieldFeature as any);
  if (!(fieldAreaM2 > 0)) throw new Error("The registered field polygon has no measurable area.");
  let validArea = 0, weightedTotal = 0, validPixels = 0, nodataPixels = 0;
  const samples: Array<{ row: number; col: number; raw: number; value: number; area_m2: number }> = [];
  for (let row = row0; row < row1; row++) {
    for (let col = col0; col < col1; col++) {
      const x0 = ox + col * rx, x1 = ox + (col + 1) * rx;
      const y0 = oy + row * ry, y1 = oy + (row + 1) * ry;
      const cell = makePolygonCell(x0, y0, x1, y1);
      const overlap = intersect(featureCollection([fieldFeature as any, cell as any]) as any);
      if (!overlap) continue;
      const overlapArea = area(overlap as any);
      if (!(overlapArea > 0)) continue;
      const raw = Number(values[(row - row0) * (col1 - col0) + (col - col0)]);
      if (!Number.isFinite(raw) || raw === meta.nodata) {
        nodataPixels++;
        continue;
      }
      const physical = raw * meta.scale + meta.offset;
      if (!Number.isFinite(physical) || physical < 0) {
        nodataPixels++;
        continue;
      }
      validArea += overlapArea;
      weightedTotal += physical * overlapArea;
      validPixels++;
      samples.push({ row, col, raw, value: physical, area_m2: Number(overlapArea.toFixed(4)) });
    }
  }
  const coverage = Math.min(1, validArea / fieldAreaM2);
  return {
    assetKey, href: asset.href, meta, fieldAreaM2, validAreaM2: validArea,
    coverage, validPixels, nodataPixels,
    mean: validArea > 0 ? weightedTotal / validArea : null,
    samples
  };
}
async function fetchStacJson(url: string, label: string) {
  const response = await fetch(url, { headers: { Accept: "application/geo+json, application/json" } });
  if (!response.ok) {
    throw new Error(label + " request failed (HTTP " + response.status + "): " + url);
  }
  const contentType = response.headers.get("content-type") ?? "";
  const body = await response.text();
  const trimmed = body.trimStart();
  if (/text\/html/i.test(contentType) || /^<!doctype\s+html|^<html/i.test(trimmed)) {
    throw new Error(label + " endpoint returned HTML instead of JSON: " + url);
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new Error(label + " endpoint returned malformed or non-JSON content: " + url);
  }
}
async function verifyAssetUrl(url: string, assetKey: string) {
  let response = await fetch(url, { method: "HEAD" });
  if (response.status === 405 || response.status === 501) {
    response = await fetch(url, { headers: { Range: "bytes=0-0" } });
  }
  if (!response.ok && response.status !== 206) {
    throw new Error("OpenLandMap raster asset is not reachable (HTTP " + response.status + "): " + assetKey);
  }
  const contentType = response.headers.get("content-type") ?? "";
  if (/text\/html/i.test(contentType)) {
    throw new Error("OpenLandMap raster asset returned HTML instead of raster content: " + assetKey);
  }
  if (response.body) await response.body.cancel();
}
function linkedUrl(links: any[], rel: string, id: string, baseUrl: string, label: string) {
  const match = (Array.isArray(links) ? links : []).find((link: any) => {
    if (link?.rel !== rel || typeof link.href !== "string") return false;
    try {
      return decodeURIComponent(new URL(link.href, baseUrl).pathname).includes(id);
    } catch {
      return false;
    }
  });
  if (!match) throw new Error("OpenLandMap STAC " + label + " link for " + id + " was not found in catalog metadata.");
  const resolved = new URL(match.href, baseUrl);
  if (resolved.protocol !== "https:") throw new Error("OpenLandMap STAC " + label + " link must use HTTPS.");
  return resolved.href;
}
async function loadStacItem() {
  const catalog = await fetchStacJson(CATALOG_URL, "OpenLandMap STAC catalog");
  if (catalog?.type !== "Catalog" || !Array.isArray(catalog.links)) {
    throw new Error("OpenLandMap STAC root catalog has an unexpected structure.");
  }
  const collectionUrl = linkedUrl(catalog.links, "child", COLLECTION_ID, CATALOG_URL, "collection");
  const collection = await fetchStacJson(collectionUrl, "OpenLandMap STAC collection");
  if (collection?.id !== COLLECTION_ID || !Array.isArray(collection.links)) {
    throw new Error("OpenLandMap STAC collection ID or link structure does not match the requested collection.");
  }
  const itemUrl = linkedUrl(collection.links, "item", ITEM_ID, collectionUrl, "item");
  const item = await fetchStacJson(itemUrl, "OpenLandMap STAC item");
  if (item?.id !== ITEM_ID || item?.collection !== COLLECTION_ID || !item?.assets || typeof item.assets !== "object") {
    throw new Error("OpenLandMap returned an unexpected STAC item or asset structure.");
  }

  const requiredAssets = [
    [MEAN_KEY, "30 m mean SOC"],
    [P16_KEY, "P16 SOC uncertainty"],
    [P84_KEY, "P84 SOC uncertainty"]
  ] as const;
  for (const [key, description] of requiredAssets) {
    const asset = item.assets[key];
    if (!asset || typeof asset.href !== "string" || !asset.href.trim()) {
      throw new Error("OpenLandMap STAC item is missing the required " + description + " asset: " + key);
    }
    const assetUrl = new URL(asset.href, itemUrl);
    if (assetUrl.protocol !== "https:") {
      throw new Error("OpenLandMap STAC asset must use HTTPS: " + key);
    }
    asset.href = assetUrl.href;
    await verifyAssetUrl(asset.href, key);
    const bands = asset["raster:bands"] ?? asset.bands;
    if (bands !== undefined && (!Array.isArray(bands) || bands.length !== 1)) {
      throw new Error("OpenLandMap STAC asset must describe exactly one raster band: " + key);
    }
  }
  resolvedItemUrl = itemUrl;
  return item;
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
  const accessToken = authorization.slice(7).trim();
  if (!accessToken) return json({ error: "Sign in required." }, 401);
  const authClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: userData, error: authError } = await authClient.auth.getUser(accessToken);
  if (authError || !userData.user) return json({ error: "Session invalid or expired." }, 401);
  if (userData.user.id !== ADMIN_UID) return json({ error: "Not authorised for this audit workspace." }, 403);

  let body: any;
  try { body = await request.json(); } catch { return json({ error: "Request body must be valid JSON." }, 400); }
  if (body.requestId !== REQUEST_ID || body.confirm !== "BALLURE_OPENLANDMAP_BASELINE_2025_CONTROLLED_TEST") {
    return json({ error: "This extraction is restricted to the existing Ballure SOC request and explicit controlled-test confirmation." }, 400);
  }

  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: req, error: reqError } = await admin.from("soc_audit_requests")
    .select("id,field_id,boundary_id,audit_mode,source_dataset,source_collection_id,source_item_id,depth_cm,minimum_valid_coverage")
    .eq("id", REQUEST_ID).maybeSingle();
  if (reqError || !req) return json({ error: "Existing Ballure SOC request was not found." }, 404);
  if (!["SOC", "BOTH"].includes(req.audit_mode) || req.source_collection_id !== COLLECTION_ID || Number(req.depth_cm) !== 30) {
    return json({ error: "Existing request source, mode or depth does not match the controlled baseline specification." }, 409);
  }
  const threshold = Number(req.minimum_valid_coverage);
  if (!Number.isFinite(threshold) || threshold < MIN_COVERAGE || threshold > 1) {
    return json({ error: "The registered request must require at least 95% valid area coverage." }, 409);
  }

  const { data: prior, error: priorError } = await admin.from("soc_baseline_results")
    .select("id,result_status,mean_soc_density_kg_m3,valid_coverage_fraction,baseline_soc_stock_t_ha,baseline_soc_stock_total_t_c,processed_at")
    .eq("request_id", REQUEST_ID).order("processed_at", { ascending: false }).limit(1);
  if (priorError) return json({ error: "Could not inspect existing baseline result." }, 500);
  if (prior?.length) return json({ status: "ALREADY_EXISTS", baseline: prior[0], message: "An existing baseline result was found. No duplicate row was created." }, 200);

  const { data: boundary, error: boundaryError } = await admin.from("audit_boundaries")
    .select("id,field_id,geometry_geojson,source_sha256,area_m2")
    .eq("id", req.boundary_id).maybeSingle();
  if (boundaryError || !boundary || boundary.field_id !== req.field_id || !boundary.geometry_geojson) {
    return json({ error: "Registered Ballure KML boundary could not be verified." }, 422);
  }
  let geometryInfo: ReturnType<typeof inspectGeometry>;
  try { geometryInfo = inspectGeometry(boundary.geometry_geojson); }
  catch (error) { return json({ error: (error as Error).message }, 422); }

  try {
    const item = await loadStacItem();
    const meanAsset = item.assets[MEAN_KEY];
    const p16Asset = item.assets[P16_KEY];
    const p84Asset = item.assets[P84_KEY];
    const mean = await extractWeighted(meanAsset, MEAN_KEY, boundary.geometry_geojson, geometryInfo.bbox);
    const p16 = p16Asset ? await extractWeighted(p16Asset, P16_KEY, boundary.geometry_geojson, geometryInfo.bbox) : null;
    const p84 = p84Asset ? await extractWeighted(p84Asset, P84_KEY, boundary.geometry_geojson, geometryInfo.bbox) : null;
    if (mean.mean === null || mean.validPixels === 0) {
      return json({ error: "The 30 m mean SOC raster contains no valid pixels intersecting the registered field. No baseline row was written." }, 422);
    }
    const coveragePass = mean.coverage >= threshold;
    const stockPerHa = mean.mean * 0.30 * 10;
    const coveredStock = stockPerHa * (mean.validAreaM2 / 10000);
    const totalStock = coveragePass ? stockPerHa * (mean.fieldAreaM2 / 10000) : null;
    const flags = ["MODEL_DERIVED_OPENLANDMAP_ESTIMATE", "NOT_FIELD_LAB_MEASUREMENT", "BASELINE_ONLY_NOT_SOC_CHANGE"];
    if (!coveragePass) flags.push("VALID_AREA_COVERAGE_BELOW_REGISTERED_THRESHOLD");
    if (!p16 || !p84 || p16.coverage < threshold || p84.coverage < threshold) flags.push("P16_P84_UNCERTAINTY_SURFACES_NOT_AVAILABLE_AT_REQUIRED_COVERAGE");
    const samplePayload = {
      itemId: item.id, itemProperties: item.properties,
      meanAsset: { key: MEAN_KEY, raster: mean.meta, samples: mean.samples },
      p16Asset: p16 ? { key: P16_KEY, raster: p16.meta, samples: p16.samples } : null,
      p84Asset: p84 ? { key: P84_KEY, raster: p84.meta, samples: p84.samples } : null
    };
    const dataHash = await sha256(JSON.stringify(samplePayload));
    const config = {
      processingVersion: PROCESSING_VERSION, collection: COLLECTION_ID, item: ITEM_ID,
      meanAssetKey: MEAN_KEY, p16AssetKey: P16_KEY, p84AssetKey: P84_KEY,
      depthTopCm: 0, depthBottomCm: 30, minimumCoverage: threshold,
      intersectionMethod: "Turf geodesic polygon-cell intersection area weighting",
      stockConversion: "kg/m3 * 0.30m * 10 = t C/ha"
    };
    const configHash = await sha256(JSON.stringify(config));
    const resultRow = {
      request_id: REQUEST_ID,
      dataset_collection_id: COLLECTION_ID,
      dataset_item_id: ITEM_ID,
      dataset_version: PROCESSING_VERSION,
      dataset_period_start: item.properties?.start_datetime?.slice(0, 10) ?? "2020-01-01",
      dataset_period_end: item.properties?.end_datetime?.slice(0, 10) ?? "2022-12-31",
      mean_asset_key: MEAN_KEY,
      uncertainty_p16_asset_key: p16Asset ? P16_KEY : null,
      uncertainty_p84_asset_key: p84Asset ? P84_KEY : null,
      mean_asset_resolution_m: 30,
      uncertainty_asset_resolution_m: p16Asset && p84Asset ? 120 : null,
      depth_top_cm: 0,
      depth_bottom_cm: 30,
      mean_soc_density_kg_m3: mean.mean,
      p16_soc_density_kg_m3: p16 && p84 && p16.coverage >= threshold && p84.coverage >= threshold ? p16.mean : null,
      p84_soc_density_kg_m3: p16 && p84 && p16.coverage >= threshold && p84.coverage >= threshold ? p84.mean : null,
      valid_coverage_fraction: Number(mean.coverage.toFixed(8)),
      valid_pixel_count: mean.validPixels,
      field_area_m2: mean.fieldAreaM2,
      baseline_soc_stock_t_ha: stockPerHa,
      baseline_soc_stock_covered_area_t_c: coveredStock,
      baseline_soc_stock_total_t_c: totalStock,
      whole_field_total_available: coveragePass,
      area_weighting_method: "Geodesic area-weighted intersection of each raster pixel cell with the registered WGS84 field polygon; no pixel-centre extrapolation.",
      stock_conversion_method: "SOC density kg/m3 × 0.30 m × 10 = t C/ha; field total = t C/ha × polygon area in ha. No SOC change is inferred.",
      uncertainty_interpretation: "P16/P84 are model prediction quantile surfaces at 120 m. Stored only when both surfaces independently meet the registered area-coverage threshold; their field means are not a calibrated field-specific confidence interval.",
      data_sha256: dataHash,
      processing_config_sha256: configHash,
      result_status: coveragePass ? "PROVISIONAL" : "BLOCKED_LOW_COVERAGE",
      quality_flags: flags,
      limitations: [
        "OpenLandMap is a model-derived gridded estimate, not a field soil-laboratory result.",
        "The source item represents 2020-2022 data; it is not a 2025 measurement.",
        "The 30 m mean surface and 120 m P16/P84 surfaces have different spatial support.",
        "The result covers 0-30 cm only and depends on source model assumptions and raster validity.",
        "Satellite vegetation indices are not converted into SOC density or SOC stock change.",
        "No bulk-density remeasurement, coarse-fragment adjustment or equivalent-soil-mass correction is performed here."
      ],
      source_metadata: {
        stac_item_url: resolvedItemUrl, collection_id: COLLECTION_ID, item_id: ITEM_ID,
        item_datetime: item.properties?.datetime ?? null,
        item_start_datetime: item.properties?.start_datetime ?? null,
        item_end_datetime: item.properties?.end_datetime ?? null,
        mean_asset: { key: MEAN_KEY, href: mean.href, scale: mean.meta.scale, offset: mean.meta.offset, nodata: mean.meta.nodata, unit: mean.meta.unit, resolution_m: 30, valid_area_m2: mean.validAreaM2, coverage_fraction: mean.coverage, valid_pixels: mean.validPixels, nodata_pixels: mean.nodataPixels },
        p16_asset: p16 ? { key: P16_KEY, href: p16.href, scale: p16.meta.scale, offset: p16.meta.offset, nodata: p16.meta.nodata, coverage_fraction: p16.coverage } : null,
        p84_asset: p84 ? { key: P84_KEY, href: p84.href, scale: p84.meta.scale, offset: p84.meta.offset, nodata: p84.meta.nodata, coverage_fraction: p84.coverage } : null,
        boundary_id: boundary.id, boundary_source_sha256: boundary.source_sha256,
        boundary_geometry_sha256: await sha256(JSON.stringify(boundary.geometry_geojson)),
        field_area_m2_from_geometry: mean.fieldAreaM2,
        field_area_m2_registered: boundary.area_m2 ?? null,
        pixel_intersection_method: "Geodesic area-weighted polygon-cell intersection; pixel grid read from GeoTIFF georeferencing.",
        coverage_threshold: threshold, processing_version: PROCESSING_VERSION
      },
      processed_at: new Date().toISOString()
    };
    if (body.dryRun === true) {
      return json({
        status: "DRY_RUN_OK",
        dry_run: true,
        database_write: "SKIPPED",
        message: "STAC retrieval, raster calibration, polygon intersection, coverage assessment and SOC calculations completed. No baseline row was inserted.",
        preview: resultRow,
        extraction: {
          field_area_m2: Number(mean.fieldAreaM2.toFixed(2)),
          valid_area_m2: Number(mean.validAreaM2.toFixed(2)),
          valid_area_coverage_percent: Number((mean.coverage * 100).toFixed(2)),
          valid_pixels: mean.validPixels,
          nodata_pixels: mean.nodataPixels,
          mean_soc_density_kg_m3: Number(mean.mean.toFixed(4)),
          stock_t_c_ha: Number(stockPerHa.toFixed(4)),
          covered_area_stock_t_c: Number(coveredStock.toFixed(4)),
          whole_field_total_t_c: totalStock === null ? null : Number(totalStock.toFixed(4)),
          coverage_threshold_percent: Number((threshold * 100).toFixed(2)),
          coverage_pass: coveragePass,
          uncertainty_p16_density_kg_m3: resultRow.p16_soc_density_kg_m3,
          uncertainty_p84_density_kg_m3: resultRow.p84_soc_density_kg_m3
        },
        provenance: {
          collection_id: COLLECTION_ID, item_id: ITEM_ID, data_sha256: dataHash,
          processing_config_sha256: configHash, processing_version: PROCESSING_VERSION
        }
      });
    }
    const { data: saved, error: saveError } = await admin.from("soc_baseline_results")
      .insert(resultRow).select("id,request_id,mean_soc_density_kg_m3,valid_coverage_fraction,baseline_soc_stock_t_ha,baseline_soc_stock_covered_area_t_c,baseline_soc_stock_total_t_c,whole_field_total_available,result_status,quality_flags,processed_at").single();
    if (saveError || !saved) {
      return json({ error: "Baseline extraction completed but the result could not be saved. No success is reported.", detail: saveError?.message ?? "Insert returned no row." }, 500);
    }
    return json({
      status: "OK",
      message: coveragePass
        ? "Baseline saved as PROVISIONAL. Coverage met the registered threshold; independent validation is still required."
        : "Baseline statistics saved as BLOCKED_LOW_COVERAGE. Covered-area values are retained, but no whole-field total was extrapolated.",
      baseline: saved,
      extraction: {
        field_area_m2: Number(mean.fieldAreaM2.toFixed(2)),
        valid_area_m2: Number(mean.validAreaM2.toFixed(2)),
        valid_area_coverage_percent: Number((mean.coverage * 100).toFixed(2)),
        valid_pixels: mean.validPixels,
        nodata_pixels: mean.nodataPixels,
        mean_soc_density_kg_m3: Number(mean.mean.toFixed(4)),
        stock_t_c_ha: Number(stockPerHa.toFixed(4)),
        covered_area_stock_t_c: Number(coveredStock.toFixed(4)),
        whole_field_total_t_c: totalStock === null ? null : Number(totalStock.toFixed(4)),
        coverage_threshold_percent: Number((threshold * 100).toFixed(2)),
        uncertainty_p16_density_kg_m3: resultRow.p16_soc_density_kg_m3,
        uncertainty_p84_density_kg_m3: resultRow.p84_soc_density_kg_m3
      },
      provenance: {
        collection_id: COLLECTION_ID, item_id: ITEM_ID, data_sha256: dataHash,
        processing_config_sha256: configHash, processing_version: PROCESSING_VERSION
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected baseline extraction error.";
    return json({ error: message.slice(0, 500), note: "No baseline row is written when raster retrieval, metadata validation or extraction fails." }, 502);
  }
});
