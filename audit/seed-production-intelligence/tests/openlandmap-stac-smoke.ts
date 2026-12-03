import { fromUrl } from "npm:geotiff@2.1.3";

const CATALOG_URL = "https://s3.eu-central-1.wasabisys.com/stac/openlandmap/catalog.json";
const COLLECTION_ID = "oc_iso.10694.1995.mg.cm3";
const ITEM_ID = "oc_iso.10694.1995.mg.cm3_20200101_20221231";
const REQUIRED_ASSETS = [
  "oc_iso.10694.1995.mg.cm3_m_30m_b0cm..30cm",
  "oc_iso.10694.1995.mg.cm3_p16_120m_b0cm..30cm",
  "oc_iso.10694.1995.mg.cm3_p84_120m_b0cm..30cm",
];

async function fetchJson(url: string, label: string): Promise<any> {
  const response = await fetch(url, {
    headers: { Accept: "application/geo+json, application/json" },
  });
  if (!response.ok) {
    throw new Error(`${label} returned HTTP ${response.status}: ${url}`);
  }
  const contentType = response.headers.get("content-type") ?? "";
  const body = await response.text();
  if (/text\/html/i.test(contentType) || /^\s*<!doctype\s+html|^\s*<html/i.test(body)) {
    throw new Error(`${label} returned HTML, not JSON: ${url}`);
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new Error(`${label} returned invalid JSON: ${url}`);
  }
}

function findLinkedUrl(
  links: any[],
  rel: string,
  id: string,
  baseUrl: string,
  label: string,
): string {
  const match = links.find((link: any) => {
    if (link?.rel !== rel || typeof link.href !== "string") return false;
    try {
      return decodeURIComponent(new URL(link.href, baseUrl).pathname).includes(id);
    } catch {
      return false;
    }
  });
  if (!match) throw new Error(`Missing STAC ${label} link for ${id}`);
  const resolved = new URL(match.href, baseUrl);
  if (resolved.protocol !== "https:") {
    throw new Error(`STAC ${label} link is not HTTPS: ${resolved.href}`);
  }
  return resolved.href;
}

async function verifyAsset(url: string, key: string): Promise<void> {
  let response = await fetch(url, { method: "HEAD" });
  if (response.status === 405 || response.status === 501) {
    response = await fetch(url, { headers: { Range: "bytes=0-0" } });
  }
  if (!response.ok && response.status !== 206) {
    throw new Error(`Asset ${key} is unreachable: HTTP ${response.status}`);
  }
  if (/text\/html/i.test(response.headers.get("content-type") ?? "")) {
    throw new Error(`Asset ${key} returned HTML, not raster content`);
  }
  if (response.body) await response.body.cancel();
  console.log(`PASS asset ${key}: HTTP ${response.status}`);
}

const catalog = await fetchJson(CATALOG_URL, "OpenLandMap catalog");
if (catalog?.type !== "Catalog" || !Array.isArray(catalog.links)) {
  throw new Error("OpenLandMap root catalog has an unexpected STAC structure");
}
const collectionUrl = findLinkedUrl(catalog.links, "child", COLLECTION_ID, CATALOG_URL, "collection");
console.log(`PASS catalog -> collection: ${collectionUrl}`);

const collection = await fetchJson(collectionUrl, "OpenLandMap collection");
if (collection?.id !== COLLECTION_ID || !Array.isArray(collection.links)) {
  throw new Error("OpenLandMap collection ID or links do not match");
}
const itemUrl = findLinkedUrl(collection.links, "item", ITEM_ID, collectionUrl, "item");
console.log(`PASS collection -> item: ${itemUrl}`);
console.log("Collection calibration metadata:", JSON.stringify({ scale: collection.scale, offset: collection.offset, layer_unit: collection.layer_unit, properties: collection.properties }));

const item = await fetchJson(itemUrl, "OpenLandMap item");
console.log("Item properties:", JSON.stringify(item.properties));
if (item?.id !== ITEM_ID || item?.collection !== COLLECTION_ID || !item?.assets) {
  throw new Error("OpenLandMap item ID, collection ID or assets do not match");
}
for (const key of REQUIRED_ASSETS) {
  const asset = item.assets[key];
  if (!asset || typeof asset.href !== "string" || !asset.href.trim()) {
    throw new Error(`Required raster asset is missing: ${key}`);
  }
  const assetUrl = new URL(asset.href, itemUrl);
  if (assetUrl.protocol !== "https:") throw new Error(`Asset URL is not HTTPS: ${key}`);
  const bands = asset["raster:bands"] ?? asset.bands;
  await verifyAssetUrl(assetUrl.href, key);
  const tiff = await fromUrl(assetUrl.href);
  const image = await tiff.getImage();
  const geoKeys = image.getGeoKeys?.() ?? {};
  const epsg = Number(geoKeys.GeographicTypeGeoKey ?? geoKeys.ProjectedCSTypeGeoKey ?? 0);
  if (epsg !== 4326) throw new Error(`Asset is not explicitly EPSG:4326: ${key} (EPSG:${epsg})`);
  if (image.getSamplesPerPixel() !== 1) throw new Error(`Asset is not single-band: ${key}`);
  const directory = image.getFileDirectory();
  const xml = String(directory.GDAL_METADATA ?? "");
  const readNumber = (name: string) => {
    const match = new RegExp(`<Item\\b[^>]*name=["']${name}["'][^>]*>([^<]+)</Item>`, "i").exec(xml);
    return match ? Number(match[1].trim()) : null;
  };
  const scale = Number.isFinite(Number(bands?.[0]?.scale)) ? Number(bands[0].scale) : readNumber("SCALE");
  const offset = Number.isFinite(Number(bands?.[0]?.offset)) ? Number(bands[0].offset) : readNumber("OFFSET");
  const nodata = bands?.[0]?.nodata ?? image.getGDALNoData();
  if (scale !== 0.1 || offset !== 0 || Number(nodata) !== 32767) {
    throw new Error(`Unexpected calibration metadata for ${key}: scale=${scale}, offset=${offset}, nodata=${nodata}`);
  }
  const origin = image.getOrigin();
  const resolution = image.getResolution();
  if (![...origin, ...resolution].every((value) => Number.isFinite(Number(value))) ||
      Number(resolution[0]) === 0 || Number(resolution[1]) === 0) {
    throw new Error(`Asset has incomplete GeoTIFF georeferencing: ${key}`);
  }
  console.log(`PASS GeoTIFF ${key}: EPSG:${epsg}, scale=${scale}, offset=${offset}, nodata=${nodata}, resolution=${resolution.join(",")}`);
}
console.log("PASS OpenLandMap STAC metadata and all required raster asset endpoints");
