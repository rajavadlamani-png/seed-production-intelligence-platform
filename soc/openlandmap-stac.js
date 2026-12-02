'use strict';

const STAC_ROOT = 'https://s3.eu-central-1.wasabisys.com/stac/openlandmap/catalog.json';
const COLLECTION_ID = 'oc_iso.10694.1995.mg.cm3';
const ASSET_KEY_PATTERN = /^oc_iso\.10694\.1995\.mg\.cm3_m_30m_b0cm\.\.30cm_20200101_20221231_g_epsg\.4326_v\d{8}$/;
const ALLOWED_HOSTS = new Set(['s3.eu-central-1.wasabisys.com']);

function trustedUrl(href, base) {
  const url = new URL(href, base);
  if (url.protocol !== 'https:' || !ALLOWED_HOSTS.has(url.hostname)) {
    throw new Error('OpenLandMap STAC returned a link outside the approved HTTPS host.');
  }
  return url;
}

async function fetchStacJson(url, fetchImpl = fetch) {
  const response = await fetchImpl(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error('OpenLandMap STAC request failed with HTTP ' + response.status + '.');
  const contentType = response.headers?.get?.('content-type') || '';
  const body = await response.json();
  if (!body || typeof body !== 'object') throw new Error('OpenLandMap STAC returned invalid JSON.');
  return body;
}

function findLink(document, rel, predicate = () => true) {
  return (document.links || []).find(link => link.rel === rel && predicate(link));
}

function assetDescriptor(item, itemUrl) {
  const candidates = Object.entries(item.assets || {}).filter(([key]) => ASSET_KEY_PATTERN.test(key));
  if (candidates.length !== 1) {
    throw new Error('Expected exactly one OpenLandMap 30 m mean SOC-density asset for 0–30 cm and 2020–2022; found ' + candidates.length + '.');
  }
  const [key, asset] = candidates[0];
  const band = Array.isArray(asset['raster:bands']) ? asset['raster:bands'][0] : null;
  if (!band) throw new Error('The SOC asset is missing raster:bands metadata.');
  const href = trustedUrl(asset.href, itemUrl);
  const epsg = asset['proj:epsg'] ?? item['proj:epsg'] ?? item.properties?.['proj:epsg'];
  if (epsg !== 4326) throw new Error('The SOC asset STAC projection metadata must explicitly identify EPSG:4326.');
  if (!Number.isFinite(band.scale) || !Number.isFinite(band.offset) ||
      band.nodata === undefined || band.nodata === null) {
    throw new Error('The SOC asset must explicitly publish raster scale, offset and nodata metadata.');
  }
  const version = key.match(/_v(\d{8})$/)?.[1];
  if (!version) throw new Error('The SOC asset key does not contain a recognised dataset version.');
  const unit = String(band.unit || band.units || '').toLowerCase().replaceAll(' ', '');
  if (unit && !['kg/m3', 'kg/m³'].includes(unit)) {
    throw new Error('The SOC-density asset band unit is not kg/m3.');
  }
  return {
    key,
    href: href.toString(),
    epsg,
    scale: band.scale,
    offset: band.offset,
    nodata: band.nodata,
    datasetVersion: 'v' + version,
    unit: 'kg C/m3',
    sourceReference: itemUrl
  };
}

async function discoverOpenLandMapSocAsset(options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const rootUrl = STAC_ROOT;
  const root = await fetchStacJson(rootUrl, fetchImpl);
  const collectionLink = findLink(root, 'child', link =>
    link.id === COLLECTION_ID || link.title === COLLECTION_ID || String(link.href || '').includes('/' + COLLECTION_ID + '/collection.json'));
  if (!collectionLink) throw new Error('OpenLandMap STAC catalogue does not expose the expected SOC-density collection.');
  const collectionUrl = trustedUrl(collectionLink.href, rootUrl).toString();
  const collection = await fetchStacJson(collectionUrl, fetchImpl);
  if (collection.id !== COLLECTION_ID) throw new Error('OpenLandMap STAC collection identifier did not match the SOC-density product.');
  const itemLinks = (collection.links || []).filter(link => link.rel === 'item');
  if (!itemLinks.length) throw new Error('The OpenLandMap SOC-density collection contains no STAC items.');
  const itemResults = [];
  for (const link of itemLinks) {
    const itemUrl = trustedUrl(link.href, collectionUrl).toString();
    const item = await fetchStacJson(itemUrl, fetchImpl);
    const match = Object.keys(item.assets || {}).some(key => ASSET_KEY_PATTERN.test(key));
    if (match) itemResults.push({ item, itemUrl });
  }
  if (itemResults.length !== 1) {
    throw new Error('Expected exactly one STAC item for the 2020–2022 30 m SOC-density product; found ' + itemResults.length + '.');
  }
  const { item, itemUrl } = itemResults[0];
  const asset = assetDescriptor(item, itemUrl);
  return {
    provider: 'OpenLandMap-soildb',
    collectionId: COLLECTION_ID,
    itemId: item.id,
    collectionUrl,
    itemUrl,
    temporalPeriod: '2020–2022',
    nativeResolutionM: 30,
    depthTopCm: 0,
    depthBottomCm: 30,
    license: collection.license || 'CC-BY-4.0',
    asset
  };
}

module.exports = { STAC_ROOT, COLLECTION_ID, ASSET_KEY_PATTERN, trustedUrl, assetDescriptor, discoverOpenLandMapSocAsset };
