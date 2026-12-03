const CATALOG_URL = "https://s3.eu-central-1.wasabisys.com/stac/openlandmap/catalog.json";
const COLLECTION_ID = "oc_iso.10694.1995.mg.cm3";
const ITEM_ID = "oc_iso.10694.1995.mg.cm3_20200101_20211231";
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
console.log("Collection link relations:", JSON.stringify((collection.links ?? []).map((link: any) => ({ rel: link.rel, href: link.href }))));
if (collection?.id !== COLLECTION_ID || !Array.isArray(collection.links)) {
  throw new Error("OpenLandMap collection ID or links do not match");
}
const itemUrl = findLinkedUrl(collection.links, "item", ITEM_ID, collectionUrl, "item");
console.log(`PASS collection -> item: ${itemUrl}`);

const item = await fetchJson(itemUrl, "OpenLandMap item");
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
  if (bands !== undefined && (!Array.isArray(bands) || bands.length !== 1)) {
    throw new Error(`Asset does not declare exactly one raster band: ${key}`);
  }
  await verifyAsset(assetUrl.href, key);
}
console.log("PASS OpenLandMap STAC metadata and all required raster asset endpoints");
