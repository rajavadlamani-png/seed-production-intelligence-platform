import { fromUrl } from "geotiff";
import proj4 from "proj4";
import polygonClipping from "polygon-clipping";
import {
  OPENLANDMAP_SOC_ITEM_URL,
  resolveOpenLandMapSocAssets,
  decodeScaledSocDensity,
} from "./stac-assets.js";
import { calculateAreaWeightedBaseline } from "./stock-calculations.js";

const EQUAL_AREA_CRS = "EPSG:6933";
const WGS84_CRS = "EPSG:4326";
const MAX_WINDOW_PIXELS = 20_000_000;
proj4.defs(EQUAL_AREA_CRS, "+proj=cea +lat_ts=30 +lon_0=0 +datum=WGS84 +units=m +no_defs +type=crs");

function asMultiPolygon(geometry) {
  if (!geometry || !["Polygon", "MultiPolygon"].includes(geometry.type)) {
    throw new Error("A Polygon or MultiPolygon KML geometry is required.");
  }
  const coordinates = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  if (!coordinates.length) throw new Error("The KML geometry contains no polygons.");
  return coordinates;
}

function transformRingDensified(ring, transform, segments = 16) {
  const output = [];
  for (let i = 0; i < ring.length - 1; i++) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[i + 1];
    const segmentCount = typeof segments === "function" ? segments([x0, y0], [x1, y1]) : segments;
    if (!Number.isInteger(segmentCount) || segmentCount < 1 || segmentCount > 10000) throw new Error("Geometry edge densification exceeds the supported limit.");
    for (let step = 0; step < segmentCount; step++) {
      const fraction = step / segmentCount;
      output.push(transform.forward([
        x0 + (x1 - x0) * fraction,
        y0 + (y1 - y0) * fraction,
      ]));
    }
  }
  output.push(transform.forward(ring[ring.length - 1]));
  return output;
}

export function projectGeometry(geometry, sourceCrs, targetCrs) {
  const transform = proj4(sourceCrs, targetCrs);
  const segmentCount = sourceCrs === WGS84_CRS
    ? (a, b) => Math.max(1, Math.ceil(Math.hypot((b[0] - a[0]) * 111320 * Math.cos(((a[1] + b[1]) / 2) * Math.PI / 180), (b[1] - a[1]) * 110574) / 5))
    : 1;
  return asMultiPolygon(geometry).map((polygon) =>
    polygon.map((ring) => transformRingDensified(ring, transform, segmentCount))
  );
}

async function sha256Hex(bytes) {
  if (!globalThis.crypto?.subtle) {
    throw new Error("Web Crypto SHA-256 is unavailable in this runtime; provenance hashing is required.");
  }
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function polygonArea(ring) {
  let twiceArea = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    twiceArea += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return Math.abs(twiceArea) / 2;
}

function multiPolygonArea(multiPolygon) {
  return multiPolygon.reduce((sum, polygon) => {
    if (!polygon.length) return sum;
    const outer = polygonArea(polygon[0]);
    const holes = polygon.slice(1).reduce((area, ring) => area + polygonArea(ring), 0);
    return sum + Math.max(0, outer - holes);
  }, 0);
}

function geometryBounds(multiPolygon) {
  const points = multiPolygon.flat(2);
  return [
    Math.min(...points.map((p) => p[0])),
    Math.min(...points.map((p) => p[1])),
    Math.max(...points.map((p) => p[0])),
    Math.max(...points.map((p) => p[1])),
  ];
}

function identifyRasterCrs(geoKeys) {
  const projected = Number(geoKeys?.ProjectedCSTypeGeoKey);
  const geographic = Number(geoKeys?.GeographicTypeGeoKey);
  if (projected === 6933) return "EPSG:6933";
  if (geographic === 4326) return "EPSG:4326";
  throw new Error("Unsupported raster CRS EPSG:" + (projected || geographic) + ". Processing is blocked rather than assuming a coordinate system.");
}

function affineForNorthUp(image) {
  const fileDirectory = image.getFileDirectory();
  const transform = fileDirectory?.ModelTransformation;
  if (Array.isArray(transform) && (Math.abs(Number(transform[1]) || 0) > 1e-12 || Math.abs(Number(transform[4]) || 0) > 1e-12)) {
    throw new Error("Rotated or sheared GeoTIFF grids are not supported.");
  }
  const origin = image.getOrigin();
  const resolution = image.getResolution();
  if (!origin || !resolution || !origin.every(Number.isFinite) || !resolution.every(Number.isFinite)) {
    throw new Error("COG affine origin/resolution metadata is unavailable.");
  }
  if (Math.abs(resolution[1]) <= 0 || Math.abs(resolution[0]) <= 0) {
    throw new Error("COG pixel resolution is invalid.");
  }
  if (resolution[1] >= 0) {
    throw new Error("Only north-up COG rasters are supported; rotated/south-up grids are rejected.");
  }
  return { origin, resolution };
}

function rasterWindow(bounds, image, origin, resolution) {
  const rasterBounds = image.getBoundingBox();
  const minX = Math.max(bounds[0], rasterBounds[0]);
  const minY = Math.max(bounds[1], rasterBounds[1]);
  const maxX = Math.min(bounds[2], rasterBounds[2]);
  const maxY = Math.min(bounds[3], rasterBounds[3]);
  if (!(maxX > minX && maxY > minY)) throw new Error("The field boundary does not overlap the SOC raster extent.");

  const width = image.getWidth(), height = image.getHeight();
  const x0 = Math.max(0, Math.floor((minX - origin[0]) / resolution[0]));
  const x1 = Math.min(width, Math.ceil((maxX - origin[0]) / resolution[0]));
  const y0 = Math.max(0, Math.floor((maxY - origin[1]) / resolution[1]));
  const y1 = Math.min(height, Math.ceil((minY - origin[1]) / resolution[1]));
  if (x1 <= x0 || y1 <= y0) throw new Error("The field boundary resolves to an empty raster window.");
  if ((x1 - x0) * (y1 - y0) > MAX_WINDOW_PIXELS) {
    throw new Error("The requested raster window exceeds the 20-million-pixel safety limit.");
  }
  return [x0, y0, x1, y1];
}

function pixelPolygonInEqualArea(col, row, origin, resolution, rasterCrs) {
  const x0 = origin[0] + col * resolution[0];
  const x1 = x0 + resolution[0];
  const y0 = origin[1] + row * resolution[1];
  const y1 = y0 + resolution[1];
  const transform = proj4(rasterCrs, EQUAL_AREA_CRS);
  const ring = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
  const pixelSegments = (a, b) => Math.max(1, Math.ceil(Math.hypot((b[0] - a[0]) * 111320 * Math.cos(((a[1] + b[1]) / 2) * Math.PI / 180), (b[1] - a[1]) * 110574) / 5));
  return [rasterCrs === WGS84_CRS ? transformRingDensified(ring, transform, pixelSegments) : ring.map(([x, y]) => transform.forward([x, y]))];
}

export async function fetchOpenLandMapSocItem(options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const itemUrl = options.itemUrl || OPENLANDMAP_SOC_ITEM_URL;
  const response = await fetchImpl(itemUrl, { headers: { Accept: "application/geo+json, application/json" } });
  if (!response.ok) throw new Error("OpenLandMap STAC item request failed (" + response.status + ").");
  const item = await response.json();
  const resolved = resolveOpenLandMapSocAssets(item);
  if (!resolved.itemId) throw new Error("The STAC item has no item ID.");
  return { item, resolved, itemUrl };
}

/**
 * Computes a 30 m SOC-density mean using densified polygon-clipping intersections
 * between each raster pixel and the KML field polygon in EPSG:6933.
 * Requires browser/Node COG range-read access and explicit STAC scale metadata.
 */
export async function processOpenLandMapSocBaseline({
  geometry,
  stacItem,
  resolvedAssets,
  minimumCoverage = 0.95,
}) {
  if (!stacItem || !resolvedAssets?.assets?.mean30m) {
    throw new Error("A validated OpenLandMap STAC item and resolved mean asset are required.");
  }
  const itemAssets = resolveOpenLandMapSocAssets(stacItem);
  if (itemAssets.itemId !== resolvedAssets.itemId || itemAssets.assets.mean30m.href !== resolvedAssets.assets.mean30m.href) {
    throw new Error("Resolved SOC asset metadata does not belong to the supplied STAC item.");
  }
  const asset = itemAssets.assets.mean30m;
  const projectedField = projectGeometry(geometry, WGS84_CRS, EQUAL_AREA_CRS);
  const sourcePolygon = polygonClipping.union(projectedField);
  const fieldBounds = geometryBounds(sourcePolygon);
  if (fieldBounds[2] - fieldBounds[0] > 40000000) throw new Error("The field extent is too wide for a single continuous processing window.");
  const fieldAreaM2 = multiPolygonArea(sourcePolygon);
  if (!Number.isFinite(fieldAreaM2) || fieldAreaM2 <= 0) throw new Error("The equal-area field geometry has no positive area.");

  const openTiff = arguments?.[0]?.openTiff || fromUrl;
  const tiff = await openTiff(asset.href);
  const image = await tiff.getImage();
  if (image.getSamplesPerPixel() !== 1) throw new Error("The SOC mean COG must contain exactly one raster band.");
  const rasterCrs = identifyRasterCrs(image.getGeoKeys());
  const { origin, resolution } = affineForNorthUp(image);

  // The selected source asset is expected to be geographic or equal-area.
  // The field is transformed to the raster CRS for a conservative read window.
  const rasterField = projectGeometry(geometry, WGS84_CRS, rasterCrs);
  const bounds = geometryBounds(rasterField);
  if (rasterCrs === "EPSG:4326" && bounds[2] - bounds[0] > 180) throw new Error("Antimeridian-crossing field boundaries are not supported by this raster-window processor.");
  const window = rasterWindow(bounds, image, origin, resolution);
  const [x0, y0, x1, y1] = window;
  const raster = await image.readRasters({ window, interleave: false });
  const values = raster[0];
  const windowWidth = x1 - x0;
  if (values.length !== windowWidth * (y1 - y0)) throw new Error("COG pixel window returned an unexpected number of values.");

  const pixels = [];
  for (let row = y0; row < y1; row++) {
    for (let col = x0; col < x1; col++) {
      const pixelRing = pixelPolygonInEqualArea(col, row, origin, resolution, rasterCrs)[0];
      const clipped = polygonClipping.intersection(sourcePolygon, [[pixelRing]]);
      if (!clipped.length) continue;
      const intersectionAreaM2 = multiPolygonArea(clipped);
      if (!(intersectionAreaM2 > 0)) continue;
      const rawIndex = (row - y0) * windowWidth + (col - x0);
      const socDensityKgM3 = decodeScaledSocDensity(values[rawIndex], asset.band);
      pixels.push({ intersectionAreaM2, socDensityKgM3 });
    }
  }

  const result = calculateAreaWeightedBaseline(pixels, fieldAreaM2, { minimumCoverage });
  const dataSha256 = await sha256Hex(new Uint8Array(values.buffer, values.byteOffset, values.byteLength));
  const geometrySha256 = await sha256Hex(new TextEncoder().encode(JSON.stringify(geometry)));
  const processingConfig = {
    geometrySha256,
    collectionId: resolvedAssets.collectionId,
    itemId: resolvedAssets.itemId,
    assetKey: asset.key,
    bandMetadata: asset.band,
    rasterCrs,
    rasterWindow: window,
    equalAreaCrs: EQUAL_AREA_CRS,
    minimumCoverage,
    depthCm: 30,
  };
  processingConfig.rasterOrigin = origin;
  processingConfig.rasterResolution = resolution;
  const processingConfigSha256 = await sha256Hex(new TextEncoder().encode(JSON.stringify(processingConfig)));
  return {
    ...result,
    source: {
      collectionId: resolvedAssets.collectionId,
      itemId: resolvedAssets.itemId,
      periodStart: resolvedAssets.periodStart,
      periodEnd: resolvedAssets.periodEnd,
      assetKey: asset.key,
      assetHref: asset.href,
      rasterCrs,
      rasterResolution: image.getResolution(),
      rasterWindow: window,
      bandMetadata: asset.band,
    },
    processing: {
      method: "DENSIFIED_PER_PIXEL_POLYGON_INTERSECTION_IN_EQUAL_AREA_EPSG_6933",
      equalAreaCrs: EQUAL_AREA_CRS,
      sourceGeometryCrs: WGS84_CRS,
      pixelIntersectionCount: pixels.length,
      minimumCoverage,
      noSpatialExtrapolation: true,
      dataSha256,
      processingConfigSha256,
      geometrySha256,
      edgeDensificationTargetM: 5,
    },
    limitations: [
      "OpenLandMap baseline is a modelled gridded soil dataset, not a field laboratory measurement.",
      "The 120 m p16/p84 contextual assets are not used to create 30 m pixel uncertainty or a field confidence interval.",
      "A valid baseline requires at least 95% area coverage; lower coverage blocks the stock outputs.",
    ],
  };
}

export { multiPolygonArea };
