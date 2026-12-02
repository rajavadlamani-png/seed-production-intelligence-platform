/**
 * Copernicus CLMS NDVI Global 300 m, 10-daily, V3 source contract.
 * Source: official CDSE Sentinel Hub product documentation and the
 * product-maintainer's V3 evalscript. Values are source DN unless stated.
 */
export const COPERNICUS_NDVI_V3 = Object.freeze({
  product: "CLMS NDVI Global 300m 10-daily V3",
  collectionId: "6303088f-3c19-4967-9038-119267c6d090",
  dataType: "byoc-6303088f-3c19-4967-9038-119267c6d090",
  tokenEndpoint: "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token",
  statisticsEndpoint: "https://sh.dataspace.copernicus.eu/statistics/v1",
  dateStart: "2014-01-21",
  cadence: "10-daily",
  nominalResolutionM: 300,
  ndvi: Object.freeze({ scale: 1 / 250, offset: -2 / 25, noDataDn: [252, 253, 254, 255] })
});

/** Decode source NDVI DN exactly as the official CLMS V3 evalscript. */
export function decodeCopernicusNdviDn(rawDn, dataMask = 1) {
  if (dataMask !== 1) return null;
  if (rawDn === null || rawDn === undefined || rawDn === "") return null;
  const dn = Number(rawDn);
  if (!Number.isInteger(dn) || dn < 0 || dn > 255) return null;
  if (COPERNICUS_NDVI_V3.ndvi.noDataDn.includes(dn)) return null;
  return dn * COPERNICUS_NDVI_V3.ndvi.scale + COPERNICUS_NDVI_V3.ndvi.offset;
}

/**
 * Construct a Statistics API request. The service computes per-dekad
 * statistics over valid nominal 300 m samples within the supplied polygon.
 * CRS84 degree resolution is approximated at the polygon's representative
 * latitude; this is not an exact equal-area pixel-intersection calculation.
 */
export function buildCopernicusNdviStatisticsRequest({ geometry, from, to }) {
  if (!geometry || !["Polygon", "MultiPolygon"].includes(geometry.type) ||
      !Array.isArray(geometry.coordinates)) {
    throw new Error("A KML-derived Polygon or MultiPolygon is required.");
  }
  if (typeof from !== "string" || typeof to !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) ||
      Number.isNaN(Date.parse(from + "T00:00:00Z")) ||
      Number.isNaN(Date.parse(to + "T00:00:00Z")) || from > to) {
    throw new Error("A valid YYYY-MM-DD date range is required.");
  }
  if (from < COPERNICUS_NDVI_V3.dateStart || to > new Date().toISOString().slice(0, 10)) {
    throw new Error("The period must be within the product availability window.");
  }
  const days = (Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000;
  if (days > 366) throw new Error("Request at most 366 days per call; use yearly chunks.");

  const positions = [];
  let vertices = 0;
  const visit = (value) => {
    if (!Array.isArray(value)) throw new Error("Invalid GeoJSON coordinates.");
    if (value.length >= 2 && typeof value[0] === "number" && typeof value[1] === "number") {
      const [lon, lat] = value;
      if (!Number.isFinite(lon) || !Number.isFinite(lat) ||
          lon < -180 || lon > 180 || lat < -90 || lat > 90) {
        throw new Error("Coordinates must be valid WGS84 longitude/latitude.");
      }
      positions.push([lon, lat]);
      vertices++;
      return;
    }
    value.forEach(visit);
  };
  visit(geometry.coordinates);
  if (vertices < 4 || vertices > 10000) throw new Error("Geometry must contain 4 to 10,000 positions.");
  const xs = positions.map((p) => p[0]), ys = positions.map((p) => p[1]);
  const bbox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  if (!(bbox[0] < bbox[2] && bbox[1] < bbox[3]) ||
      bbox[2] - bbox[0] > 5 || bbox[3] - bbox[1] > 5) {
    throw new Error("Geometry extent is invalid or exceeds five degrees.");
  }
  const latitude = (bbox[1] + bbox[3]) / 2;
  const resx = 300 / (111320 * Math.max(0.1, Math.cos(latitude * Math.PI / 180)));
  const resy = 300 / 110574;
  const evalscript = `//VERSION=3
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
  return { ndvi: [raw * factor + offset], dataMask: [samples.dataMask] };
}`;
  return {
    input: {
      bounds: {
        bbox, geometry,
        properties: { crs: "http://www.opengis.net/def/crs/OGC/1.3/CRS84" }
      },
      data: [{
        type: COPERNICUS_NDVI_V3.dataType,
        dataFilter: { timeRange: { from: from + "T00:00:00Z", to: to + "T23:59:59Z" } }
      }]
    },
    aggregation: {
      timeRange: { from: from + "T00:00:00Z", to: to + "T23:59:59Z" },
      aggregationInterval: { of: "P10D", lastIntervalBehavior: "SHORTEN" },
      evalscript, resx, resy
    },
    calculations: { ndvi: { statistics: { default: { percentiles: { k: [10, 50, 90] } } } }
  };
}
