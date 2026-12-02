/**
 * Copernicus CLMS NDVI 300 m 10-daily V3 source contract.
 *
 * Product facts are taken from the CLMS Product User Manual, NDVI 300m V3.0
 * (Issue I1.00, 26 Nov 2025) and the official CDSE Sentinel Hub product page.
 *
 * This module deliberately contains no client secret, token exchange, or
 * browser-side credential storage. Sentinel Hub BYOC/Process access requires
 * an authenticated service integration; a secure server-side token broker is
 * required before this source can be called by the report centre.
 */
export const COPERNICUS_NDVI_V3 = Object.freeze({
  product: "CLMS NDVI Global 300m 10-daily V3",
  collectionId: "6303088f-3c19-4967-9038-119267c6d090",
  dataType: "byoc-6303088f-3c19-4967-9038-119267c6d090",
  processApi: "https://sh.dataspace.copernicus.eu/api/v1/process",
  dateStart: "2014-01-21",
  cadence: "10-daily",
  nominalResolutionM: 300,
  bands: Object.freeze({
    ndvi: { name: "NDVI", scale: 0.004, offset: -0.08, noData: [252, 253, 254, 255] },
    uncertainty: { name: "NDVI_unc", scale: 0.001, offset: 0, noData: [65535] },
    observations: { name: "NOBS", scale: 1, offset: 0, noData: [255] },
    quality: { name: "QFLAG", scale: 1, offset: 0, noData: [255] }
  }),
  qualityPolicy: Object.freeze({
    excludeNoObservationsBit: true,
    excludeExtremeWarningBits: [3, 5],
    excludeSnowFlag: true
  })
});

/**
 * Decode the source NDVI digital number (DN) using the product's documented
 * scale_factor and add_offset. Pass the raw source DN, not a value already
 * converted by a processing service.
 */
export function decodeCopernicusNdviDn(rawDn) {
  if (rawDn === null || rawDn === undefined || rawDn === "") return null;
  const dn = Number(rawDn);
  if (!Number.isInteger(dn) || dn < 0 || dn > 255) return null;
  if (COPERNICUS_NDVI_V3.bands.ndvi.noData.includes(dn)) return null;
  const value = dn * COPERNICUS_NDVI_V3.bands.ndvi.scale +
    COPERNICUS_NDVI_V3.bands.ndvi.offset;
  if (value < -0.08 || value > 0.92) return null;
  return value;
}

/**
 * Conservative source-quality gate. It excludes missing/no-observation
 * records, snow-affected records, and extreme BRDF-fit warnings in either
 * red or NIR inputs. Ordinary warning bits are retained but flagged.
 *
 * QFLAG semantics are bitwise as specified by the CLMS Product User Manual.
 */
export function assessCopernicusNdviQuality({ ndviDn, nobs, qflag }) {
  const ndvi = decodeCopernicusNdviDn(ndviDn);
  const observations = Number(nobs);
  const flag = Number(qflag);
  if (ndvi === null || !Number.isInteger(observations) ||
      observations < 0 || observations > 32 ||
      !Number.isInteger(flag) || flag < 0 || flag > 254) {
    return { accepted: false, status: "MISSING_OR_INVALID", ndvi: null, reasons: ["Invalid DN, NOBS or QFLAG."] };
  }
  const reasons = [];
  if (observations === 0 || (flag & 1) !== 0) reasons.push("NO_CLEAR_OBSERVATIONS");
  if ((flag & 2) !== 0) reasons.push("SNOW_FLAGGED");
  if ((flag & (1 << 3)) !== 0) reasons.push("RED_EXTREME_WARNING");
  if ((flag & (1 << 5)) !== 0) reasons.push("NIR_EXTREME_WARNING");
  const warning = (flag & ((1 << 2) | (1 << 4))) !== 0;
  if (warning) reasons.push("BRDF_WARNING");
  const rejected = reasons.some((reason) =>
    ["NO_CLEAR_OBSERVATIONS", "SNOW_FLAGGED", "RED_EXTREME_WARNING", "NIR_EXTREME_WARNING"].includes(reason)
  );
  return {
    accepted: !rejected,
    status: rejected ? "REJECTED" : warning ? "AVAILABLE_WITH_WARNING" : "AVAILABLE",
    ndvi: rejected ? null : ndvi,
    nobs: observations,
    qflag: flag,
    reasons
  };
}

/**
 * Sentinel Hub BYOC requests need an OAuth access token. The browser app must
 * obtain it from a secure server-side broker; never put client_secret values
 * or long-lived tokens in this repository or sessionStorage.
 */
export function buildCopernicusNdviProcessRequest({
  geometry,
  from,
  to,
  width,
  height
}) {
  if (!geometry || !["Polygon", "MultiPolygon"].includes(geometry.type)) {
    throw new Error("A registered KML Polygon or MultiPolygon is required.");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(from)) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(String(to)) || from > to) {
    throw new Error("A valid inclusive date range is required.");
  }
  if (!Number.isInteger(width) || !Number.isInteger(height) ||
      width < 1 || height < 1 || width * height > 2_000_000) {
    throw new Error("Output dimensions are invalid or exceed the 2-million-pixel safety limit.");
  }
  return {
    input: {
      bounds: {
        geometry,
        properties: { crs: "http://www.opengis.net/def/crs/EPSG/0/4326" }
      },
      data: [{
        type: COPERNICUS_NDVI_V3.dataType,
        dataFilter: {
          timeRange: {
            from: from + "T00:00:00Z",
            to: to + "T23:59:59Z"
          }
        }
      }]
    },
    output: {
      width,
      height,
      responses: [{ identifier: "default", format: { type: "image/tiff" } }]
    },
    evalscript: `//VERSION=3
function setup() {
  return {
    input: [{ bands: ["NDVI", "NDVI_unc", "NOBS", "QFLAG"] }],
    output: { bands: 4, sampleType: "FLOAT32" },
    mosaicking: "SIMPLE"
  };
}
function evaluatePixel(sample) {
  return [sample.NDVI, sample.NDVI_unc, sample.NOBS, sample.QFLAG];
}`
  };
}
