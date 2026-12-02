import test from "node:test";
import assert from "node:assert/strict";
import proj4 from "proj4";
import {fetchSoilGridsClay0To30} from "./soilgrids-wcs.js";

const geometry={type:"Polygon",coordinates:[[[78,17],[78.01,17],[78.01,17.01],[78,17.01],[78,17]]]};
proj4.defs("EPSG:54009","+proj=moll +lon_0=0 +datum=WGS84 +units=m +no_defs");

function fakeImage(value,noData=-32768){
  const corners=[[78,17],[78.01,17],[78.01,17.01],[78,17.01]].map((p)=>proj4("EPSG:4326","EPSG:54009",p));
  const xs=corners.map((p)=>p[0]),ys=corners.map((p)=>p[1]);
  const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
  const origin=[minX-500,maxY+500,0],resolution=[maxX-minX+1000,-(maxY-minY+1000),0];
  return {
    getGeoKeys:()=>({ProjectedCSTypeGeoKey:54009}),
    getSamplesPerPixel:()=>1,
    getOrigin:()=>origin,
    getResolution:()=>resolution,
    getGDALNoData:()=>noData,
    getWidth:()=>1,getHeight:()=>1,
    readRasters:async()=>[new Float32Array([value])]
  };
}
function responseForCapabilities(){
  return {ok:true,text:async()=>[
    "<wcs:CoverageId>clay_0-5cm_mean</wcs:CoverageId>",
    "<wcs:CoverageId>clay_5-15cm_mean</wcs:CoverageId>",
    "<wcs:CoverageId>clay_15-30cm_mean</wcs:CoverageId>"
  ].join("")};
}

test("SoilGrids WCS retrieves three clay depth layers and calculates 0–30 cm thickness-weighted mean",async()=>{
  const values=[200,300,400];
  let imageIndex=0;
  const urls=[];
  const result=await fetchSoilGridsClay0To30({
    geometry,
    fetchImpl:async(url)=>{
      urls.push(url);
      if(url.includes("GetCapabilities"))return responseForCapabilities();
      return {ok:true,arrayBuffer:async()=>new Uint8Array([1,2,3,4]).buffer};
    },
    openTiff:async()=>({getImage:async()=>fakeImage(values[imageIndex++])})
  });
  assert.equal(result.status,"PROVISIONAL");
  assert.ok(Math.abs(result.clayContentPercent-33.3333333333)<1e-6);
  assert.ok(result.validCoverageFraction>=0.95);
  assert.equal(result.layers.length,3);
  assert.equal(result.layers[0].meanClayPercent,20);
  assert.equal(result.layers[1].meanClayPercent,30);
  assert.equal(result.layers[2].meanClayPercent,40);
  assert.ok(urls.some((url)=>url.includes("OUTPUTCRS=http%3A%2F%2Fwww.opengis.net%2Fdef%2Fcrs%2FEPSG%2F0%2F54009")));
});

test("NoData in a depth layer blocks clay result rather than extrapolating",async()=>{
  let imageIndex=0;
  const result=await fetchSoilGridsClay0To30({
    geometry,
    fetchImpl:async(url)=>url.includes("GetCapabilities")?responseForCapabilities():{
      ok:true,arrayBuffer:async()=>new Uint8Array([1,2,3,4]).buffer
    },
    openTiff:async()=>({getImage:async()=>fakeImage(imageIndex++===2?-32768:250)})
  });
  assert.equal(result.status,"BLOCKED_LOW_COVERAGE");
  assert.equal(result.clayContentPercent,null);
  assert.equal(result.validCoverageFraction,0);
});

test("missing NoData metadata and missing WCS coverage IDs fail closed",async()=>{
  await assert.rejects(()=>fetchSoilGridsClay0To30({
    geometry,
    fetchImpl:async(url)=>url.includes("GetCapabilities")?responseForCapabilities():{
      ok:true,arrayBuffer:async()=>new Uint8Array([1,2,3,4]).buffer
    },
    openTiff:async()=>({getImage:async()=>fakeImage(250,undefined)})
  }),/NoData metadata is absent/);
  await assert.rejects(()=>fetchSoilGridsClay0To30({
    geometry,
    fetchImpl:async()=>({ok:true,text:async()=>"no coverage identifiers"})
  }),/does not advertise required coverage/);
});
