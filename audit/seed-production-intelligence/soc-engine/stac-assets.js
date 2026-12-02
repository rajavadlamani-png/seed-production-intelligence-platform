export const OPENLANDMAP_SOC_COLLECTION = "oc_iso.10694.1995.mg.cm3";
export const OPENLANDMAP_SOC_ITEM_URL =
  "https://stac.openlandmap.org/oc_iso.10694.1995.mg.cm3/oc_iso.10694.1995.mg.cm3_20200101_20211231/oc_iso.10694.1995.mg.cm3_20200101_20211231.json";

export const OPENLANDMAP_SOC_ASSETS = Object.freeze({
  mean30m: "oc_iso.10694.1995.mg.cm3_m_30m_b0cm..30cm",
  mean120m: "oc_iso.10694.1995.mg.cm3_m_120m_b0cm..30cm",
  p16_120m: "oc_iso.10694.1995.mg.cm3_p16_120m_b0cm..30cm",
  p84_120m: "oc_iso.10694.1995.mg.cm3_p84_120m_b0cm..30cm",
});

export function resolveOpenLandMapSocAssets(item) {
  if (!item || typeof item !== "object") throw new Error("A STAC Item object is required.");
  const collection = item.collection || item.properties?.collection;
  if (collection && collection !== OPENLANDMAP_SOC_COLLECTION) {
    throw new Error("Unexpected OpenLandMap collection: " + collection);
  }
  const assets = item.assets || {};
  const required = ["mean30m", "mean120m", "p16_120m", "p84_120m"];
  const resolved = {};
  for (const key of required) {
    const assetKey = OPENLANDMAP_SOC_ASSETS[key];
    const asset = assets[assetKey];
    if (!asset || typeof asset.href !== "string" || !/^https?:\/\//i.test(asset.href)) {
      throw new Error("Required OpenLandMap COG asset is missing or has no valid href: " + assetKey);
    }
    resolved[key] = {
      key: assetKey,
      href: asset.href,
      type: asset.type || null,
      roles: Array.isArray(asset.roles) ? asset.roles : [],
    };
  }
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
