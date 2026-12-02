'use strict';

const {
  normalizeGeometry, geometryAreaM2, geometryBounds, polygonPixelOverlapAreaM2
} = require('./openlandmap-geometry');

const ALLOWED_COG_HOSTS = new Set([
  's3.eu-central-1.wasabisys.com',
  's3.openlandmap.org',
  'stac.openlandmap.org'
]);

function validateAsset(asset) {
  if (!asset || typeof asset.href !== 'string') throw new Error('Each SOC raster asset must provide an href.');
  const url = new URL(asset.href);
  if (url.protocol !== 'https:' || !ALLOWED_COG_HOSTS.has(url.hostname)) {
    throw new Error('SOC raster asset must use an approved OpenLandMap HTTPS host.');
  }
  if (asset.epsg !== 4326) throw new Error('Only WGS84 EPSG:4326 SOC rasters are currently supported.');
  if (!Number.isFinite(asset.scale) || !Number.isFinite(asset.offset)) {
    throw new Error('Raster scale and offset must be explicitly supplied by trusted STAC raster metadata.');
  }
  if (asset.nodata === undefined || asset.nodata === null) {
    throw new Error('Raster nodata value must be explicitly supplied by trusted STAC metadata.');
  }
  return url;
}

function rasterWindowForBounds(bounds, imageBounds, width, height) {
  const [xmin, ymin, xmax, ymax] = bounds;
  const [rminx, rminy, rmaxx, rmaxy] = imageBounds;
  const xRes = (rmaxx - rminx) / width;
  const yRes = (rmaxy - rminy) / height;
  // Small normalized-coordinate tolerance prevents floating-point noise from
  // expanding a window by one row/column at exact pixel boundaries.
  const tolerance = 1e-9;
  const left = Math.max(0, Math.floor((xmin - rminx) / xRes + tolerance));
  const right = Math.min(width, Math.ceil((xmax - rminx) / xRes - tolerance));
  const top = Math.max(0, Math.floor((rmaxy - ymax) / yRes + tolerance));
  const bottom = Math.min(height, Math.ceil((rmaxy - ymin) / yRes - tolerance));
  if (right <= left || bottom <= top) return null;
  return { window: [left, top, right, bottom], xRes, yRes };
}

/**
 * Read COG assets through an injected GeoTIFF reader (fromUrl) and calculate
 * exact polygon-vs-pixel overlap on the source WGS84 grid. The injected reader
 * keeps this core testable without downloading large global rasters.
 */
async function extractOpenLandMapSocFromAssets(input, fromUrl) {
  if (typeof fromUrl !== 'function') throw new Error('A Cloud-Optimized GeoTIFF reader is required.');
  const geometry = input.geometry;
  const fieldAreaM2 = geometryAreaM2(geometry);
  if (!Number.isFinite(fieldAreaM2) || fieldAreaM2 <= 0) throw new Error('Field polygon area is invalid.');
  if (!Number.isFinite(input.minimumCoverageFraction) ||
      input.minimumCoverageFraction <= 0 || input.minimumCoverageFraction > 1) {
    throw new Error('minimumCoverageFraction must be greater than 0 and at most 1.');
  }
  if (!Array.isArray(input.assets) || !input.assets.length) throw new Error('At least one intersecting OpenLandMap COG asset is required.');

  const bounds = geometryBounds(geometry);
  let weightedDensity = 0;
  let validAreaM2 = 0;
  let pixelCount = 0;
  const assetProvenance = [];

  for (const asset of input.assets) {
    const url = validateAsset(asset);
    const tiff = await fromUrl(url.toString());
    const image = await tiff.getImage();
    const imageBounds = image.getBoundingBox();
    const width = image.getWidth();
    const height = image.getHeight();
    const epsg = image.getGeoKeys()?.GeographicTypeGeoKey;
    if (epsg !== 4326) throw new Error('COG GeoTIFF internal CRS is not EPSG:4326.');
    const nativeResolution = image.getResolution();
    if (!Array.isArray(nativeResolution) || nativeResolution.length < 2 ||
        nativeResolution[0] <= 0 || nativeResolution[1] >= 0 ||
        Math.abs(nativeResolution[0] - 0.00025) > 1e-8 ||
        Math.abs(Math.abs(nativeResolution[1]) - 0.00025) > 1e-8) {
      throw new Error('Only north-up 0.00025-degree OpenLandMap 30 m source grids are supported.');
    }
    const windowInfo = rasterWindowForBounds(bounds, imageBounds, width, height);
    if (!windowInfo) continue;
    const [left, top, right, bottom] = windowInfo.window;
    const raster = await image.readRasters({ window: windowInfo.window, samples: [0] });
    const values = Array.isArray(raster) ? raster[0] : raster;
    const windowWidth = right - left;
    const windowHeight = bottom - top;
    if (!values || values.length !== windowWidth * windowHeight) {
      throw new Error('COG reader returned an unexpected raster window.');
    }
    const [rminx, rminy, rmaxx, rmaxy] = imageBounds;
    const xRes = (rmaxx - rminx) / width;
    const yRes = (rmaxy - rminy) / height;
    let assetPixels = 0;

    for (let row = top; row < bottom; row++) {
      const pixelYmax = rmaxy - row * yRes;
      const pixelYmin = pixelYmax - yRes;
      for (let col = left; col < right; col++) {
        const pixelXmin = rminx + col * xRes;
        const pixelXmax = pixelXmin + xRes;
        const overlap = polygonPixelOverlapAreaM2(
          geometry, pixelXmin, pixelYmin, pixelXmax, pixelYmax
        );
        if (overlap <= 0) continue;
        const raw = Number(values[(row - top) * windowWidth + (col - left)]);
        if (!Number.isFinite(raw) || raw === asset.nodata) continue;
        const density = raw * asset.scale + asset.offset;
        if (!Number.isFinite(density) || density < 0) continue;
        weightedDensity += density * overlap;
        validAreaM2 += overlap;
        assetPixels++;
      }
    }
    assetProvenance.push({
      assetKey: asset.key || null,
      href: url.toString(),
      datasetVersion: asset.datasetVersion || null,
      validPixelCount: assetPixels
    });
    pixelCount += assetPixels;
  }

  const areaToleranceM2 = Math.max(0.05, fieldAreaM2 * 0.001);
  if (validAreaM2 > fieldAreaM2 + areaToleranceM2) {
    throw new Error('Valid pixel overlap exceeds field area; duplicate or overlapping COG tiles may have been supplied.');
  }
  const coverageFraction = Math.min(1, validAreaM2 / fieldAreaM2);
  const sufficient = validAreaM2 > 0 && coverageFraction >= input.minimumCoverageFraction;
  const meanDensity = sufficient ? weightedDensity / validAreaM2 : null;
  const stockTCPerHa = meanDensity === null ? null : meanDensity * 3;
  return {
    status: sufficient ? 'CALCULATED' : 'INSUFFICIENT_SPATIAL_COVERAGE',
    provider: 'OpenLandMap-soildb',
    product: 'soil organic carbon density',
    units: 'kg C/m3',
    depthTopCm: 0,
    depthBottomCm: 30,
    nativeResolutionM: 30,
    temporalPeriod: '2020–2022',
    fieldAreaM2,
    fieldAreaHa: fieldAreaM2 / 10000,
    validSourceAreaM2: validAreaM2,
    validCoverageFraction: coverageFraction,
    minimumCoverageFraction: input.minimumCoverageFraction,
    validPixelCount: pixelCount,
    meanSocDensityKgM3: meanDensity,
    baselineStockTCPerHa: stockTCPerHa,
    estimatedFieldCarbonTC: stockTCPerHa === null ? null : stockTCPerHa * fieldAreaM2 / 10000,
    uncertainty: {
      status: 'NOT_AVAILABLE_AT_30M',
      predictionIntervalResolutionM: 120,
      note: 'Provider documentation states that prediction intervals are distributed at 120 m; no 30 m interval is inferred.'
    },
    qualityFlags: [
      'MODELLED_GRID_BASELINE_NOT_LABORATORY_VERIFIED',
      '30M_GRID_SUPPORT_NOT_FIELD_MEASUREMENT',
      'SOC_DENSITY_USED_DIRECTLY_NO_SECOND_BULK_DENSITY_OR_COARSE_FRAGMENT_CORRECTION'
    ],
    sourceAssets: assetProvenance
  };
}

module.exports = { validateAsset, rasterWindowForBounds, extractOpenLandMapSocFromAssets };
