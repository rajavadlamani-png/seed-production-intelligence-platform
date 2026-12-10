import { fromArrayBuffer } from "geotiff";
import proj4 from "proj4";
import polygonClipping from "polygon-clipping";
import { projectGeometry, multiPolygonArea } from "./baseline-processing.js";

const WCS_ENDPOINT="https://maps.isric.org/mapserv";
const MAP_PATH="/map/clay.map";
const WCS_VERSION="2.0.1";
const OUTPUT_CRS="EPSG:54009";
const SUBSETTING_CRS="EPSG:4326";
const CLAY_COVERAGES=[
  {id:"clay_0-5cm_mean",depthCm:5},
  {id:"clay_5-15cm_mean",depthCm:10},
  {id:"clay_15-30cm_mean",depthCm:15}
];
const MAX_RASTER_PIXELS=1_000_000;
proj4.defs(OUTPUT_CRS,"+proj=moll +lon_0=0 +datum=WGS84 +units=m +no_defs");

function geometryCoordinates(geometry){
  if(!geometry||!["Polygon","MultiPolygon"].includes(geometry.type))throw new Error("A registered KML Polygon or MultiPolygon is required.");
  return geometry.type==="Polygon"?[geometry.coordinates]:geometry.coordinates;
}
function geographicBounds(geometry){
  const points=geometryCoordinates(geometry).flat(2);
  if(!points.length||points.some((p)=>!Number.isFinite(p[0])||!Number.isFinite(p[1])||p[0]<-180||p[0]>180||p[1]<-90||p[1]>90))throw new Error("Invalid WGS84 field geometry.");
  const xs=points.map((p)=>p[0]),ys=points.map((p)=>p[1]);
  return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
}
function sha256Hex(bytes){
  if(!globalThis.crypto?.subtle)throw new Error("Web Crypto SHA-256 is required for SoilGrids provenance.");
  return globalThis.crypto.subtle.digest("SHA-256",bytes).then((digest)=>
    [...new Uint8Array(digest)].map((b)=>b.toString(16).padStart(2,"0")).join(""));
}
function responseOk(response,label){
  if(!response.ok)throw new Error("SoilGrids "+label+" returned HTTP "+response.status+".");
}
function coverageIds(xml){
  return [...String(xml).matchAll(/<(?:[\w.-]+:)?CoverageId\b[^>]*>([^<]+)<\/(?:[\w.-]+:)?CoverageId>/g)].map((m)=>m[1].trim());
}
function buildCoverageUrl(coverageId,bounds){
  const [minLon,minLat,maxLon,maxLat]=bounds;
  const url=new URL(WCS_ENDPOINT);
  url.searchParams.set("map",MAP_PATH);
  url.searchParams.set("SERVICE","WCS");
  url.searchParams.set("VERSION",WCS_VERSION);
  url.searchParams.set("REQUEST","GetCoverage");
  url.searchParams.set("COVERAGEID",coverageId);
  url.searchParams.set("FORMAT","GEOTIFF_INT16");
  url.searchParams.append("SUBSET","Lat("+minLat+","+maxLat+")");
  url.searchParams.append("SUBSET","Long("+minLon+","+maxLon+")");
  url.searchParams.set("SUBSETTINGCRS","http://www.opengis.net/def/crs/EPSG/0/4326");
  url.searchParams.set("OUTPUTCRS","http://www.opengis.net/def/crs/EPSG/0/54009");
  return url.toString();
}
function rasterMetadata(image){
  const keys=image.getGeoKeys?.()||{};
  if(Number(keys.ProjectedCSTypeGeoKey)!==54009)throw new Error("SoilGrids WCS raster did not return the requested EPSG:54009 output CRS.");
  if(image.getSamplesPerPixel?.()!==1)throw new Error("SoilGrids clay coverage must contain exactly one raster band.");
  const origin=image.getOrigin?.(),resolution=image.getResolution?.();
  if(!origin||!resolution||!origin.every(Number.isFinite)||!resolution.every(Number.isFinite)||
     resolution[0]<=0||resolution[1]>=0)throw new Error("SoilGrids raster affine metadata is missing or not north-up.");
  const noDataRaw=image.getGDALNoData?.()??image.getFileDirectory?.()?.GDAL_NODATA;
  const noData=Number(noDataRaw);
  if(noDataRaw===undefined||noDataRaw===null||noDataRaw===""||!Number.isFinite(noData))throw new Error("SoilGrids GeoTIFF NoData metadata is absent; clay aggregation is blocked.");
  const width=image.getWidth(),height=image.getHeight();
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<=0||height<=0||width*height>MAX_RASTER_PIXELS)throw new Error("SoilGrids WCS raster exceeds the 1-million-pixel safety limit.");
  return {origin,resolution,noData,width,height};
}
function pixelIntersectionArea(field,col,row,origin,resolution){
  const x0=origin[0]+col*resolution[0],x1=x0+resolution[0];
  const y0=origin[1]+row*resolution[1],y1=y0+resolution[1];
  const pixel=[[x0,y0],[x1,y0],[x1,y1],[x0,y1],[x0,y0]];
  const intersection=polygonClipping.intersection(field,[[pixel]]);
  return intersection.length?multiPolygonArea(intersection):0;
}
async function aggregateCoverage(image,field){
  const meta=rasterMetadata(image);
  const raster=await image.readRasters({interleave:false});
  const values=raster[0];
  if(!values||values.length!==meta.width*meta.height)throw new Error("SoilGrids raster returned an unexpected pixel count.");
  let validArea=0,weighted=0,intersectedArea=0,pixelCount=0;
  for(let row=0;row<meta.height;row++){
    for(let col=0;col<meta.width;col++){
      const area=pixelIntersectionArea(field,col,row,meta.origin,meta.resolution);
      if(!(area>0))continue;
      intersectedArea+=area;
      const raw=Number(values[row*meta.width+col]);
      if(!Number.isFinite(raw)||raw===meta.noData)continue;
      const clayPercent=raw/10;
      if(clayPercent<0||clayPercent>100)throw new Error("SoilGrids clay value falls outside 0–100% after the documented conversion factor.");
      validArea+=area;weighted+=clayPercent*area;pixelCount++;
    }
  }
  const fieldAreaM2=multiPolygonArea(field);
  const coverageFraction=validArea/fieldAreaM2;
  const rasterFraction=intersectedArea/fieldAreaM2;
  return {
    meanClayPercent:validArea>0?weighted/validArea:null,
    // Floating-point polygon clipping can produce a tiny overshoot at shared edges.
    // Clamp only the reported fractions; do not alter the area-weighted mean.
    validCoverageFraction:Math.max(0,Math.min(1,coverageFraction)),
    rasterCoverageFraction:Math.max(0,Math.min(1,rasterFraction)),
    validAreaM2:validArea,
    intersectedAreaM2:intersectedArea,
    validPixelCount:pixelCount,
    noData:meta.noData,
    origin:meta.origin,
    resolution:meta.resolution,
    width:meta.width,
    height:meta.height
  };
}

export async function fetchSoilGridsClay0To30({geometry,minimumCoverage=0.95,fetchImpl=fetch,openTiff=fromArrayBuffer}={}){
  if(!(minimumCoverage>0&&minimumCoverage<=1))throw new Error("Minimum SoilGrids coverage must be between 0 and 1.");
  const bounds=geographicBounds(geometry);
  if(bounds[2]-bounds[0]>180)throw new Error("Antimeridian-crossing fields are not supported by this SoilGrids WCS request.");
  const projected=projectGeometry(geometry,"EPSG:4326",OUTPUT_CRS);
  const field=polygonClipping.union(projected);
  const fieldAreaM2=multiPolygonArea(field);
  if(!(fieldAreaM2>0))throw new Error("Projected field geometry has no positive area.");
  const capabilitiesUrl=new URL(WCS_ENDPOINT);
  capabilitiesUrl.searchParams.set("map",MAP_PATH);
  capabilitiesUrl.searchParams.set("SERVICE","WCS");
  capabilitiesUrl.searchParams.set("VERSION",WCS_VERSION);
  capabilitiesUrl.searchParams.set("REQUEST","GetCapabilities");
  const capabilitiesResponse=await fetchImpl(capabilitiesUrl.toString(),{headers:{Accept:"application/xml,text/xml"}});
  responseOk(capabilitiesResponse,"GetCapabilities");
  const xml=await capabilitiesResponse.text();
  const available=new Set(coverageIds(xml));
  for(const coverage of CLAY_COVERAGES)if(!available.has(coverage.id))throw new Error("SoilGrids WCS does not advertise required coverage "+coverage.id+".");

  const layers=[];
  for(const coverage of CLAY_COVERAGES){
    const url=buildCoverageUrl(coverage.id,bounds);
    const response=await fetchImpl(url,{headers:{Accept:"image/tiff"}});
    responseOk(response,coverage.id);
    const bytes=await response.arrayBuffer();
    if(bytes.byteLength<128)throw new Error("SoilGrids returned an unexpectedly small GeoTIFF response for "+coverage.id+".");
    const image=await (await openTiff(bytes)).getImage();
    const aggregate=await aggregateCoverage(image,field);
    const dataSha256=await sha256Hex(bytes);
    layers.push({...coverage,url,dataSha256,...aggregate});
  }
  const coverageFractions=layers.map((layer)=>layer.validCoverageFraction);
  const minimumObservedCoverage=Math.min(...coverageFractions);
  const blocked=minimumObservedCoverage<minimumCoverage;
  const weightedClay=blocked?null:layers.reduce((sum,layer)=>sum+layer.meanClayPercent*layer.depthCm,0)/30;
  const provenanceBytes=new TextEncoder().encode(JSON.stringify({
    geometry,bounds,coverageIds:CLAY_COVERAGES,minimumCoverage,
    layers:layers.map(({id,depthCm,url,dataSha256,validCoverageFraction,rasterCoverageFraction,resolution,noData})=>
      ({id,depthCm,url,dataSha256,validCoverageFraction,rasterCoverageFraction,resolution,noData}))
  }));
  return {
    status:blocked?"BLOCKED_LOW_COVERAGE":"PROVISIONAL",
    clayContentPercent:weightedClay,
    validCoverageFraction:minimumObservedCoverage,
    fieldAreaM2,
    depthWeightedMethod:"THICKNESS_WEIGHTED_MEAN_OF_0_5_5_15_15_30_CM_LAYERS",
    conversion:"SoilGrids mapped clay g/kg divided by documented factor 10 to conventional percent.",
    source:"ISRIC SoilGrids 2.0 WCS",
    sourceUrl:WCS_ENDPOINT,
    sourceVersion:"SoilGrids 2.0; rolling service release; retrieval timestamp recorded.",
    dataSha256:await sha256Hex(provenanceBytes),
    layers,
    limitations:[
      "SoilGrids is a 250 m modelled global soil prediction, not a field laboratory measurement.",
      "Clay content is a depth-weighted mean of the 0–5, 5–15 and 15–30 cm prediction layers.",
      "At least "+Math.round(minimumCoverage*100)+"% valid field-area coverage is required; missing raster coverage and NoData are not extrapolated.",
      "SoilGrids map release is rolling; exact source layer IDs, WCS request URLs, raster NoData, resolution and data hashes are retained."
    ],
    retrievedAt:new Date().toISOString()
  };
}
