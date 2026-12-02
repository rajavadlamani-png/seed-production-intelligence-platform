'use strict';
const assert = require('node:assert/strict');
const { discoverOpenLandMapSocAsset, STAC_ROOT, COLLECTION_ID } = require('./openlandmap-stac');

const assetKey = 'oc_iso.10694.1995.mg.cm3_m_30m_b0cm..30cm_20200101_20221231_g_epsg.4326_v20250204';
const root = {
  links: [{ rel:'child', id:COLLECTION_ID, href:'./oc_iso.10694.1995.mg.cm3/collection.json' }]
};
const collection = {
  id:COLLECTION_ID, license:'CC-BY-4.0',
  links:[{rel:'item',href:'./oc_iso.10694.1995.mg.cm3_20200101_20221231/oc_iso.10694.1995.mg.cm3_20200101_20221231.json'}]
};
const itemUrl = 'https://s3.eu-central-1.wasabisys.com/stac/openlandmap/oc_iso.10694.1995.mg.cm3/oc_iso.10694.1995.mg.cm3_20200101_20221231/oc_iso.10694.1995.mg.cm3_20200101_20221231.json';
const item = {
  id:'soc-2020-2022', properties:{'proj:epsg':4326},
  assets:{
    [assetKey]:{
      href:'https://s3.eu-central-1.wasabisys.com/openlandmap/soildb/' + assetKey + '.tif',
      'proj:epsg':4326,
      'raster:bands':[{scale:0.1,offset:0,nodata:32767,unit:'kg/m3'}]
    }
  }
};
const docs = new Map([
  [STAC_ROOT,root],
  ['https://s3.eu-central-1.wasabisys.com/stac/openlandmap/oc_iso.10694.1995.mg.cm3/collection.json',collection],
  [itemUrl,item]
]);
const fetchImpl = async url => {
  const body = docs.get(url);
  if (!body) return {ok:false,status:404,json:async()=>({})};
  return {ok:true,status:200,headers:{get:()=> 'application/json'},json:async()=>body};
};
(async()=>{
  const found = await discoverOpenLandMapSocAsset({fetchImpl});
  assert.equal(found.provider,'OpenLandMap-soildb');
  assert.equal(found.asset.key,assetKey);
  assert.equal(found.asset.scale,0.1);
  assert.equal(found.asset.nodata,32767);
  assert.equal(found.asset.epsg,4326);
  assert.equal(found.license,'CC-BY-4.0');
  const badItem = {...item,assets:{[assetKey]:{...item.assets[assetKey],href:'https://example.org/evil.tif'}}};
  docs.set(itemUrl,badItem);
  await assert.rejects(()=>discoverOpenLandMapSocAsset({fetchImpl}),/approved HTTPS host/);
  console.log('OpenLandMap STAC discovery tests passed.');
})().catch(error=>{console.error(error);process.exitCode=1;});
