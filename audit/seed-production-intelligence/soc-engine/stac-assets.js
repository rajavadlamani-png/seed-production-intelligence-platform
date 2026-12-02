export const OPENLANDMAP_SOC_COLLECTION = "oc_iso.10694.1995.mg.cm3";
export const OPENLANDMAP_SOC_ITEM_URL =
  "https://stac.openlandmap.org/oc_iso.10694.1995.mg.cm3/oc_iso.10694.1995.mg.cm3_20200101_20211231/oc_iso.10694.1995.mg.cm3_20200101_20211231.json";

export const OPENLANDMAP_SOC_ASSETS = Object.freeze({
  mean30m: "oc_iso.10694.1995.mg.cm3_m_30m_b0cm..30cm",
  mean120m: "oc_iso.10694.1995.mg.cm3_m_120m_b0cm..30cm",
  p16_120m: "oc_iso.10694.1995.mg.cm3_p16_120m_b0cm..30cm",
  p84_120m: "oc_iso.10694.1995.mg.cm3_p84_120m_b0cm..30cm",
});

function resolveAsset(assets, logicalName) {
  const key = OPENLANDMAP_SOC_ASSETS[logicalName];
  const asset = assets[key];
  if (!asset || typeof asset.href !== "string" || !/^https?:\/\//i.test(asset.href)) {
    throw new Error("Required OpenLandMap COG asset is missing or has no valid href: " + key);
  }
  const band = Array.isArray(asset["raster:bands"]) ? asset["raster:bands"][0] : null;
  return {
    key,
    href: asset.href,
    type: asset.type || null,
    roles: Array.isArray(asset.roles) ? asset.roles : [],
    band: band ? {
      dataType: band.data_type ?? null,
      unit: band.unit ?? null,
      scale: band.scale ?? null,
      offset: band.offset ?? null,
      nodata: band.nodata ?? null,
    } : null,
  };
}

export function resolveOpenLandMapSocAssets(item) {
  if (!item || typeof item !== "object") throw new Error("A STAC Item object is required.");
  const collection = item.collection || item.properties?.collection;
  if (collection !== OPENLANDMAP_SOC_COLLECTION) {
    throw new Error("STAC item collection is missing or does not match the required OpenLandMap collection.");
  }
  if (typeof item.id !== "string" || !item.id.trim()) {
    throw new Error("The OpenLandMap STAC item has no valid item ID.");
  }
  const assets = item.assets || {};
  const resolved = {
    mean30m: resolveAsset(assets, "mean30m"),
    mean120m: resolveAsset(assets, "mean120m"),
    p16_120m: resolveAsset(assets, "p16_120m"),
    p84_120m: resolveAsset(assets, "p84_120m"),
  };
  const properties = item.properties || {};
  return {
    collectionId: OPENLANDMAP_SOC_COLLECTION,
    itemId: item.id || null,
    periodStart: properties.start_datetime || properties.datetime || null,
    periodEnd: properties.end_datetime || properties.datetime || null,
    assets: resolved,
    sourceMetadata: {
      license: item.license || null,
      providers: item.providers || [],
      itemVersion: properties.version || properties.data_version || null,
    },
  };
}

/**
 * Decode a raw COG band value only from the scale/offset/nodata metadata
 * carried by the exact STAC asset. Never guess the source's integer scale.
 */
export function decodeScaledSocDensity(rawValue, bandMetadata) {
  if (rawValue === null || rawValue === undefined || rawValue === "") return null;
  if (!bandMetadata || bandMetadata.scale === null || bandMetadata.scale === undefined || !Number.isFinite(Number(bandMetadata.scale)) || Number(bandMetadata.scale) === 0) {
    throw new Error("STAC raster band scale is missing; refusing to guess SOC-density units.");
  }
  if (bandMetadata.nodata === null || bandMetadata.nodata === undefined) {
    throw new Error("STAC raster band NoData metadata is missing; refusing to interpret possible NoData cells as SOC values.");
  }
  const raw = Number(rawValue);
  if (!Number.isFinite(raw)) return null;
  if (bandMetadata.nodata !== null && bandMetadata.nodata !== undefined && raw === Number(bandMetadata.nodata)) return null;
  const offset = bandMetadata.offset === null || bandMetadata.offset === undefined ? 0 : Number(bandMetadata.offset);
  if (!Number.isFinite(offset)) throw new Error("STAC raster band offset is invalid.");
  const decoded = raw * Number(bandMetadata.scale) + offset;
  if (!Number.isFinite(decoded) || decoded < 0) return null;
  return decoded;
}
