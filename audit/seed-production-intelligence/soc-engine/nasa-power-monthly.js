const API_ROOT = "https://power.larc.nasa.gov/api/temporal/monthly/point";
const FILL_VALUES = new Set([-999, -999.0]);

function assertGeometry(geometry) {
  if (!geometry || !["Polygon","MultiPolygon"].includes(geometry.type) || !Array.isArray(geometry.coordinates)) {
    throw new Error("A registered WGS84 Polygon or MultiPolygon boundary is required.");
  }
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  if (!polygons.length) throw new Error("The registered field boundary has no polygon rings.");
  for (const polygon of polygons) {
    if (!Array.isArray(polygon) || !polygon.length) throw new Error("Invalid polygon ring structure.");
    for (const ring of polygon) {
      if (!Array.isArray(ring) || ring.length < 4) throw new Error("A polygon ring must contain at least four coordinates.");
      for (const point of ring) {
        if (!Array.isArray(point) || !Number.isFinite(point[0]) || !Number.isFinite(point[1]) ||
            point[0] < -180 || point[0] > 180 || point[1] < -90 || point[1] > 90) {
          throw new Error("Boundary coordinates must be valid WGS84 longitude/latitude pairs.");
        }
      }
    }
  }
  return polygons;
}

function ringCentroid(ring) {
  let twiceArea=0, x=0, y=0;
  for(let i=0;i<ring.length-1;i++){
    const cross=ring[i][0]*ring[i+1][1]-ring[i+1][0]*ring[i][1];
    twiceArea+=cross;x+=(ring[i][0]+ring[i+1][0])*cross;y+=(ring[i][1]+ring[i+1][1])*cross;
  }
  if(Math.abs(twiceArea)<1e-12) return {area:0,x:0,y:0};
  return {area:twiceArea/2,x:x/(3*twiceArea),y:y/(3*twiceArea)};
}

function pointInRing(point,ring) {
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[i],b=ring[j];
    const intersects=((a[1]>point[1])!==(b[1]>point[1])) &&
      (point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0]);
    if(intersects)inside=!inside;
  }
  return inside;
}

function pointInPolygon(point,polygon) {
  if(!pointInRing(point,polygon[0]))return false;
  for(let i=1;i<polygon.length;i++)if(pointInRing(point,polygon[i]))return false;
  return true;
}

export function representativeFieldPoint(geometry) {
  const polygons=assertGeometry(geometry);
  let weightedX=0,weightedY=0,totalArea=0;
  for(const polygon of polygons){
    const exterior=ringCentroid(polygon[0]);
    if(!exterior.area)continue;
    let area=Math.abs(exterior.area),x=exterior.x,y=exterior.y;
    for(let i=1;i<polygon.length;i++){
      const hole=ringCentroid(polygon[i]);
      if(!hole.area)continue;
      const holeArea=Math.abs(hole.area);
      area-=holeArea;
      x=(x*(area+holeArea)-hole.x*holeArea)/Math.max(area,1e-12);
      y=(y*(area+holeArea)-hole.y*holeArea)/Math.max(area,1e-12);
    }
    if(area>0){weightedX+=x*area;weightedY+=y*area;totalArea+=area;}
  }
  let point=totalArea>0?[weightedX/totalArea,weightedY/totalArea]:null;
  const contains=point&&polygons.some((polygon)=>pointInPolygon(point,polygon));
  if(!contains){
    const largest=polygons.reduce((best,current)=>{
      const a=Math.abs(ringCentroid(current[0]).area);
      const b=Math.abs(ringCentroid(best[0]).area);
      return a>b?current:best;
    },polygons[0]);
    const ring=largest[0];
    point=[ring[0][0],ring[0][1]];
  }
  if(!point||!point.every(Number.isFinite))throw new Error("Could not determine a representative field coordinate.");
  return {longitude:Number(point[0].toFixed(6)),latitude:Number(point[1].toFixed(6)),
    method:contains?"PLANAR_LON_LAT_AREA_WEIGHTED_CENTROID":"EXTERIOR_RING_VERTEX_FALLBACK",
    spatialWarning:"One NASA POWER grid-cell point is used as a representative-location proxy. This is not a field-polygon spatial average and may not represent within-field climate variability."};
}

function monthEnd(year,month){return new Date(Date.UTC(year,month,0)).toISOString().slice(0,10);}
function daysInMonth(year,month){return new Date(Date.UTC(year,month,0)).getUTCDate();}
function sha256Hex(text){
  return crypto.subtle.digest("SHA-256",new TextEncoder().encode(text)).then((buffer)=>
    [...new Uint8Array(buffer)].map((byte)=>byte.toString(16).padStart(2,"0")).join(""));
}

export async function fetchNasaPowerMonthlyClimate({geometry,year,fetchImpl=fetch}={}) {
  if(!Number.isInteger(year)||year<1981||year>new Date().getUTCFullYear()-1){
    throw new Error("Select a completed calendar year from 1981 to the previous year.");
  }
  const point=representativeFieldPoint(geometry);
  const url=new URL(API_ROOT);
  url.search=new URLSearchParams({
    parameters:"PRECTOTCORR,T2M",community:"AG",
    longitude:String(point.longitude),latitude:String(point.latitude),
    start:String(year),end:String(year),format:"JSON"
  }).toString();
  const response=await fetchImpl(url.toString(),{headers:{Accept:"application/json"}});
  if(!response.ok)throw new Error("NASA POWER returned HTTP "+response.status+".");
  const responseText=await response.text();
  const payload=JSON.parse(responseText);
  const parameters=payload?.properties?.parameter;
  const header=payload?.header||{};
  if(!parameters?.PRECTOTCORR||!parameters?.T2M)throw new Error("NASA POWER response did not include both requested monthly parameters.");
  const units=payload?.parameters||{};
  const rainUnit=units.PRECTOTCORR?.units||units.PRECTOTCORR?.unit;
  const tempUnit=units.T2M?.units||units.T2M?.unit;
  if(rainUnit!=="mm/day"||!["C","°C"].includes(tempUnit))throw new Error("NASA POWER parameter units did not match the expected mm/day and °C contract.");
  const digest=await sha256Hex(responseText);
  const apiVersion=header.api?.version||header.version||null;
  const records=[];
  const missing=[];
  for(let month=1;month<=12;month++){
    const key=String(year)+String(month).padStart(2,"0");
    const rawRain=parameters.PRECTOTCORR[key];
    const rawTemp=parameters.T2M[key];
    const rain=rawRain===null||rawRain===undefined||rawRain===""?NaN:Number(rawRain);
    const temp=rawTemp===null||rawTemp===undefined||rawTemp===""?NaN:Number(rawTemp);
    const start=year+"-"+String(month).padStart(2,"0")+"-01";
    const end=monthEnd(year,month);
    const rainAvailable=Number.isFinite(rain)&&!FILL_VALUES.has(rain);
    const tempAvailable=Number.isFinite(temp)&&!FILL_VALUES.has(temp);
    if(!rainAvailable||!tempAvailable)missing.push(start);
    records.push({
      variable_name:"rainfall_mm",period_start:start,period_end:end,
      value_numeric:rainAvailable?Number((rain*daysInMonth(year,month)).toFixed(4)):null,
      unit:"mm",source_name:"NASA POWER Monthly API (MERRA-2)",
      source_uri:url.toString(),source_version:apiVersion,
      data_sha256:digest,quality_status:rainAvailable?"AVAILABLE":"MISSING",
      metadata:{parameter:"PRECTOTCORR",raw_value:rainAvailable?rain:null,raw_unit:rainUnit,
        transformation:"Monthly mean daily precipitation (mm/day) multiplied by calendar days to derive monthly total (mm).",
        location:point,spatial_resolution_note:"NASA POWER grid-cell point proxy; not field polygon mean.",
        spatial_method:point.method,source_header:header}
    });
    records.push({
      variable_name:"mean_air_temperature_c",period_start:start,period_end:end,
      value_numeric:tempAvailable?temp:null,unit:"°C",
      source_name:"NASA POWER Monthly API (MERRA-2)",
      source_uri:url.toString(),source_version:apiVersion,
      data_sha256:digest,quality_status:tempAvailable?"AVAILABLE":"MISSING",
      metadata:{parameter:"T2M",raw_value:tempAvailable?temp:null,raw_unit:tempUnit,
        transformation:"Monthly mean air temperature at 2 m; no temporal conversion.",
        location:point,spatial_resolution_note:"NASA POWER grid-cell point proxy; not field polygon mean.",
        spatial_method:point.method,source_header:header}
    });
  }
  return {
    provider:"NASA POWER",apiUrl:url.toString(),apiVersion,year,point,
    dataSha256:digest,records,missingMonths:missing,
    complete:records.length===24&&missing.length===0,
    limitations:[
      point.spatialWarning,
      "NASA POWER meteorological reanalysis is regional/grid-cell information, not a field weather-station measurement.",
      "Only rainfall and mean air temperature are retrieved. Open-pan evaporation, crop cover, plant carbon and FYM carbon are not supplied by this adapter."
    ],
    retrievedAt:new Date().toISOString()
  };
}
