import { createClient } from "npm:@supabase/supabase-js@2.95.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY") ?? "";
const ADMIN_ID = "3ea28d32-2c4c-4a95-8918-d80c71b0234a";
const CONFIG_ID = "9463103f-5b3d-4bd8-8cd7-ce437fe9e607";
const TOKEN_URL = "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token";
const CONNECTOR_URL = "https://anvora-eo-connector.raja-vadlamani.workers.dev/api/sentinel1";
async function requestStatistics(geometry:any,from:string,to:string){
  const fromTime=new Date(from+"T00:00:00.000Z"),toTime=new Date(to+"T23:59:59.999Z");
  const lat=(geometry.bbox[1]+geometry.bbox[3])/2;
  const evalscript=`//VERSION=3
function setup() {
  return {
    input: [{ bands: ["VV", "VH", "dataMask"] }],
    output: [
      { id: "backscatter", bands: 2, sampleType: "FLOAT32" },
      { id: "dataMask", bands: 1 }
    ]
  };
}
function evaluatePixel(samples) {
  return { backscatter: [samples.VV, samples.VH], dataMask: [samples.dataMask] };
}`;
  const payload={
    operation:"sentinel1-statistics",
    input:{bounds:{bbox:geometry.bbox,geometry,properties:{crs:"http://www.opengis.net/def/crs/OGC/1.3/CRS84"}},
      data:[{type:"sentinel-1-grd",dataFilter:{},processing:{orthorectify:true,backCoeff:"GAMMA0_TERRAIN"}}]},
    aggregation:{timeRange:{from:fromTime.toISOString(),to:toTime.toISOString()},aggregationInterval:{of:"P1D"},evalscript,
      resx:10/(111320*Math.max(.01,Math.cos(lat*Math.PI/180))),resy:10/110574},
    calculations:{default:{statistics:{default:{percentiles:{k:[10,50,90]}}}}},
    providerEndpoint:"https://sh.dataspace.copernicus.eu/statistics/v1",
    requestedAt:new Date().toISOString(),clientVersion:"SEED-PRODUCTION-MONITOR-EO-0.1"
  };
  const response=await fetchJson(CONNECTOR_URL,{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify(payload)},90000);
  return {payload,response};
}
const ODATA_URL = "https://catalogue.dataspace.copernicus.eu/odata/v1/Products";
const VERSION = "S1-FIELD-APP-WORKER-KML-POLYGON-1.0";
const CORS = { "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods":"POST, OPTIONS", "Content-Type":"application/json" };
const json = (body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:CORS});
const validDate=(v:unknown)=>typeof v==="string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v+"T00:00:00Z"));
async function digest(value:unknown){const bytes=typeof value==="string"?new TextEncoder().encode(value):new TextEncoder().encode(JSON.stringify(value));const d=await crypto.subtle.digest("SHA-256",bytes);return [...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,"0")).join("");}
function coordinatePairs(g:any){const out:number[][]=[];const visit=(v:any)=>{if(!Array.isArray(v))return;if(v.length>=2&&typeof v[0]==="number"&&typeof v[1]==="number"){out.push([v[0],v[1]]);return;}v.forEach(visit);};visit(g?.coordinates);return out;}
function bboxOf(g:any){if(!["Polygon","MultiPolygon"].includes(g?.type))throw new Error("Boundary must be a Polygon or MultiPolygon.");const p=coordinatePairs(g);if(!p.length)throw new Error("Boundary contains no coordinates.");const xs=p.map(x=>x[0]),ys=p.map(x=>x[1]);const b=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];if(b[0]>=b[2]||b[1]>=b[3])throw new Error("Boundary bounding box is degenerate.");return b;}
async function fetchJson(url:string,init:RequestInit={},timeout=90000){const c=new AbortController();const t=setTimeout(()=>c.abort(),timeout);try{const r=await fetch(url,{...init,signal:c.signal});const txt=await r.text();let v:any={};try{v=txt?JSON.parse(txt):{};}catch{v={message:txt.slice(0,400)};}if(!r.ok)throw new Error("Provider HTTP "+r.status+": "+String(v.error||v.message||v.detail||"request failed").slice(0,300));return v;}catch(e){if((e as Error).name==="AbortError")throw new Error("Provider request timed out.");throw e;}finally{clearTimeout(t);}}
function attr(item:any,name:string){const a=Array.isArray(item?.Attributes)?item.Attributes:[];const x=a.find((z:any)=>String(z?.Name||"").toLowerCase()===name.toLowerCase());return x?.Value??x?.["OData.CSC.IntegerAttribute"]?.Value??x?.["OData.CSC.StringAttribute"]?.Value??x?.["OData.CSC.DoubleAttribute"]?.Value??x?.["OData.CSC.DateTimeOffsetAttribute"]?.Value??null;}
function orbitOf(item:any){const n=Number(attr(item,"relativeOrbitNumber"));const d=String(attr(item,"orbitDirection")||"").toUpperCase();const direction=d.includes("ASC")?"ASCENDING":d.includes("DESC")?"DESCENDING":"";return Number.isInteger(n)&&n>=1&&n<=175&&direction?{orbit:n,direction}:null;}
async function catalogue(g:any,from:string,to:string){const [a,b,c,d]=bboxOf(g);const wkt="POLYGON(("+a+" "+b+","+c+" "+b+","+c+" "+d+","+a+" "+d+","+a+" "+b+"))";const filter="Collection/Name eq 'SENTINEL-1' and contains(Name,'IW_GRDH') and contains(Name,'DV') and OData.CSC.Intersects(area=geography'SRID=4326;"+wkt+"') and ContentDate/Start ge "+from+"T00:00:00.000Z and ContentDate/Start le "+to+"T23:59:59.999Z";let next:string|null=ODATA_URL+"?"+new URLSearchParams({"$filter":filter,"$expand":"Attributes","$orderby":"ContentDate/Start asc","$top":"1000"});const all:any[]=[];let pages=0;while(next&&pages++<5){const v=await fetchJson(next,{headers:{Accept:"application/json"}});if(Array.isArray(v.value))all.push(...v.value);next=typeof v["@odata.nextLink"]==="string"?v["@odata.nextLink"]:null;}if(!all.length)throw new Error("Copernicus catalogue returned zero Sentinel-1 IW dual-polarisation products for the field search envelope and selected date range.");const items=all.map(x=>{const o=orbitOf(x),at=String(x?.ContentDate?.Start||""),date=at.slice(0,10);if(!o||!validDate(date)||date<from||date>to)return null;return{id:String(x.Id||""),name:String(x.Name||""),at,end:String(x?.ContentDate?.End||""),date,orbit:o.orbit,direction:o.direction,platform:String(x.Name||"").split("_")[0]};}).filter((x:any)=>x?.id);if(!items.length)throw new Error("Copernicus returned "+all.length+" candidate product(s), but none contained usable relative-orbit, orbit-direction and acquisition-date metadata.");return items;}
function choose(items:any[],requestedOrbit:number|null,requestedDirection:string|null){const f=items.filter(x=>(requestedOrbit===null||x.orbit===requestedOrbit)&&(!requestedDirection||x.direction===requestedDirection));if(!f.length)throw new Error("No acquisitions match the requested orbit filter.");const counts=new Map<string,any>();for(const x of f){const k=x.orbit+"|"+x.direction;const v=counts.get(k)||{orbit:x.orbit,direction:x.direction,dates:new Set<string>()};v.dates.add(x.date);counts.set(k,v);}const options=[...counts.values()].map(x=>({orbit:x.orbit,direction:x.direction,count:x.dates.size})).sort((a,b)=>b.count-a.count||a.orbit-b.orbit);const selected=options[0];const groups=new Map<string,any[]>();for(const x of f.filter(x=>x.orbit===selected.orbit&&x.direction===selected.direction)){const k=x.date+"|"+x.platform;const v=groups.get(k)||[];v.push(x);groups.set(k,v);}const acquisitions=[...groups.values()].map(g=>({date:g[0].date,at:g.map(x=>x.at).sort()[0],end:g.map(x=>x.end).sort().slice(-1)[0],ids:g.map(x=>x.id).sort(),names:g.map(x=>x.name).sort(),platform:g[0].platform})).sort((a,b)=>a.at.localeCompare(b.at));for(let i=0;i<acquisitions.length;i++)for(let j=0;j<i;j++){const x=acquisitions[i],y=acquisitions[j];if(x.platform!==y.platform&&new Date(x.at)<=new Date(y.end)&&new Date(y.at)<=new Date(x.end))throw new Error("Overlapping platform acquisition windows cannot be separated reliably; extraction stopped.");}return{selected,options,acquisitions};}

function linearPowerToDb(value:any){const n=Number(value);return Number.isFinite(n)&&n>0?10*Math.log10(n):null;}
function backscatterBandStats(interval:any,band:"B0"|"B1"){
  return interval?.outputs?.backscatter?.bands?.[band]?.stats??interval?.outputs?.backscatter?.bands?.[band]??null;
}
Deno.serve(async(req:Request)=>{if(req.method==="OPTIONS")return new Response("ok",{headers:CORS});if(req.method!=="POST")return json({error:"Use POST."},405);if(!SUPABASE_URL||!ANON_KEY||!SERVICE_KEY)return json({error:"SDE server configuration is incomplete."},500);const authorization=req.headers.get("Authorization")||"";if(!authorization.startsWith("Bearer "))return json({error:"Sign in required."},401);const authClient=createClient(SUPABASE_URL,ANON_KEY,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});const {data:authData,error:authError}=await authClient.auth.getUser();if(authError||!authData?.user)return json({error:"Session invalid or expired."},401);if(authData.user.id!==ADMIN_ID)return json({error:"This account is not authorized for the SDE audit workspace."},403);let body:any;try{body=await req.json();}catch{return json({error:"Request body must be valid JSON."},400);}const fieldId=String(body.fieldId||""),from=body.from,to=body.to;const requestedOrbit=body.relativeOrbit===null||body.relativeOrbit===undefined||body.relativeOrbit===""?null:Number(body.relativeOrbit);const requestedDirection=["ASCENDING","DESCENDING"].includes(body.orbitDirection)?body.orbitDirection:null;if(!fieldId||!validDate(from)||!validDate(to)||from>to)return json({error:"Select a field and valid date range."},400);if((Date.parse(to+"T00:00:00Z")-Date.parse(from+"T00:00:00Z"))/86400000>365)return json({error:"Date range cannot exceed 365 days."},400);if(requestedOrbit!==null&&(!Number.isInteger(requestedOrbit)||requestedOrbit<1||requestedOrbit>175))return json({error:"Relative orbit must be an integer from 1 to 175."},400);
const admin=createClient(SUPABASE_URL,SERVICE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const {data:field,error:fieldErr}=await admin.from("audit_fields").select("id,field_code,crop,is_synthetic,project_id").eq("id",fieldId).maybeSingle();if(fieldErr||!field)return json({error:"SDE field not found."},404);
const {data:boundary,error:boundaryErr}=await admin.from("audit_boundaries").select("id,version_no,geometry_geojson,geometry_bbox,area_m2,vertex_count,source_sha256,storage_path,original_filename").eq("field_id",fieldId).order("version_no",{ascending:false}).limit(1).maybeSingle();if(boundaryErr||!boundary)return json({error:"No registered KML boundary exists for this field."},422);
if(!boundary.geometry_geojson||!boundary.source_sha256)return json({error:"Registered boundary geometry or provenance hash is missing."},422);
const bbox=bboxOf(boundary.geometry_geojson);const {data:config,error:configErr}=await admin.from("audit_configs").select("id,config_name,config_version,config_json,config_sha256,status").eq("id",CONFIG_ID).single();if(configErr||!config||config.status!=="VALIDATION_ONLY")return json({error:"The frozen SDE validation configuration is unavailable or has changed; extraction stopped."},500);
const {data:model,error:modelErr}=await admin.from("audit_model_registry").select("id,model_key,model_version,model_type,status").eq("model_key","sde-satellite-evidence-extraction").eq("model_version","1.0.0").single();if(modelErr||!model||model.status!=="NOT_VALIDATED"||model.model_type!=="RULE_BASED")return json({error:"The versioned evidence-extraction model is unavailable or has changed; extraction stopped."},500);
const {data:run,error:runErr}=await admin.from("audit_runs").insert({field_id:field.id,boundary_id:boundary.id,config_id:config.id,model_id:model.id,project_id:field.project_id,requested_by:authData.user.id,monitoring_start:from,monitoring_end:to,status:"running",app_version:"SDA-WORKBENCH-0.2.0",worker_versions:{sentinel1:VERSION,connector:"sde-direct-copernicus",provider:"Copernicus Data Space direct"},program_applicability:{status:"NOT_ASSESSED"},summary:{stage:"S1 acquisition extraction",scientific_status:"VALIDATION_ONLY",boundary_version:boundary.version_no,boundary_sha256:boundary.source_sha256,config_sha256:config.config_sha256,interpretation:"not_performed"}}).select("id").single();if(runErr||!run)return json({error:"Could not create SDE audit run: "+(runErr?.message||"unknown error")},500);
let saved=0,missing:string[]=[];const rawHashes:string[]=[];const errors:string[]=[];const acquisitionDiagnostics:any[]=[];let selected:any=null,options:any[]=[];try{
const items=await catalogue(boundary.geometry_geojson,from,to);const chosen=choose(items,requestedOrbit,requestedDirection);selected=chosen.selected;options=chosen.options;
const geometry={...boundary.geometry_geojson,bbox};
const statsResult=await requestStatistics(geometry,from,to);
const statsResponse=statsResult.response;
if(statsResponse?.status&&statsResponse.status!=="OK")throw new Error("ANVORA Worker returned status "+String(statsResponse.status)+".");
const intervals=Array.isArray(statsResponse?.data?.data)?statsResponse.data.data:[];
if(!intervals.length)throw new Error("ANVORA Worker returned HTTP success but no Sentinel-1 observation intervals for this field and date range.");
const selectedByDate=new Map<string,any[]>();
chosen.acquisitions.forEach((acq:any)=>{const list=selectedByDate.get(acq.date)||[];list.push(acq);selectedByDate.set(acq.date,list);});
const rawText=JSON.stringify({request:statsResult.payload,response:statsResponse,processingVersion:VERSION,boundaryId:boundary.id,boundarySha256:boundary.source_sha256,diagnostic:{expectedAcquisitionDates:chosen.acquisitions.map((x:any)=>x.date),returnedIntervals:intervals.map((x:any)=>({from:x?.interval?.from??null,to:x?.interval?.to??null,outputs:Object.keys(x?.outputs||{})}))}});
const rawHash=await digest(rawText);
const rawPath=run.id+"/S1/worker-response-"+rawHash.slice(0,12)+".json";
const {error:rawUploadError}=await admin.storage.from("audit-evidence").upload(rawPath,new Blob([rawText],{type:"application/json"}),{contentType:"application/json",upsert:false});
if(rawUploadError)throw new Error("ANVORA Worker raw response could not be retained: "+rawUploadError.message);
rawHashes.push(rawHash);
const seenDates=new Set<string>();
for(const interval of intervals){
  const intervalStart=String(interval?.interval?.from||"");
  const date=intervalStart.slice(0,10);
  if(!validDate(date)||date<from||date>to)continue;
  const candidates=selectedByDate.get(date)||[];
  if(!candidates.length)continue;
  if(candidates.length>1)throw new Error("More than one Sentinel-1 catalogue acquisition maps to "+date+"; refusing to attribute a daily Worker interval to a single orbit/platform.");
  if(seenDates.has(date))throw new Error("ANVORA Worker returned duplicate daily intervals for "+date+"; refusing duplicate observations.");
  seenDates.add(date);
  const acq=candidates[0];
  const vvs=backscatterBandStats(interval,"B0"),vhs=backscatterBandStats(interval,"B1");
  const vv=linearPowerToDb(vvs?.percentiles?.["50.0"]??vvs?.percentiles?.["50"]);
  const vh=linearPowerToDb(vhs?.percentiles?.["50.0"]??vhs?.percentiles?.["50"]);
  const diff=vv===null||vh===null?null:vv-vh;
  const geometryPixelRaw=statsResponse?.data?.geometryPixelCount??statsResponse?.geometryPixel_count??statsResponse?.geometry_pixel_count??statsResponse?.data?.geometry_pixel_count??null;
  const geometryPixels=geometryPixelRaw===null||geometryPixelRaw===undefined?null:Number(geometryPixelRaw);
  const sample=Number(vvs?.sampleCount),nodata=Number(vvs?.noDataCount);
  const countsValid=geometryPixels!==null&&Number.isFinite(geometryPixels)&&geometryPixels>0&&Number.isFinite(sample)&&Number.isFinite(nodata)&&sample>=nodata&&nodata>=0;
  if(!countsValid)throw new Error("ANVORA Worker response did not contain consistent geometryPixelCount, sampleCount and noDataCount values for "+date+".");
  const valid=sample-nodata;
  if(valid>geometryPixels!)throw new Error("Valid pixel count exceeds the polygon geometry pixel count for "+date+".");
  if(vv===null||vh===null||diff===null||valid<1){missing.push(date);acquisitionDiagnostics.push({date,status:"NO_VALID_BACKSCATTER_STATISTICS",rawResponsePath:rawPath,rawResponseSha256:rawHash});continue;}
  const observation={
    run_id:run.id,sensor:"S1",acquisition_key:acq.ids.join("|"),product_name:acq.names.join(" | "),
    provider:statsResponse?.provider||"ANVORA Earth Observation Worker",acquired_at:intervalStart,
    aggregation_start:intervalStart,aggregation_end:String(interval?.interval?.to||""),
    platform:acq.platform,relative_orbit:selected.orbit,orbit_direction:selected.direction,
    processing_version:"S1-FIELD-APP-WORKER-KML-POLYGON-1.0",
    vv_median_db:Number(vv.toFixed(4)),vh_median_db:Number(vh.toFixed(4)),
    vv_iqr_db:null,vh_iqr_db:null,valid_pixel_count:valid,no_data_pixel_count:Math.max(0,geometryPixels!-valid),
    valid_pixel_fraction:Number((valid/geometryPixels!).toFixed(6)),
    indices:{vv_minus_vh_median_db:Number(diff.toFixed(4))},quality_flags:[],
    provider_metadata:{catalogue_product_ids:acq.ids,catalogue_product_names:acq.names,platform:acq.platform,
      geometry_pixel_count:geometryPixels,sample_count:sample,no_data_count:nodata,valid_pixel_count:valid,
      valid_coverage_fraction:valid/geometryPixels!,spatial_scope:"complete_registered_kml_polygon",
      catalogue_search_geometry:"boundary_bbox_only",statistics:"daily 50th percentile of valid pixels within complete imported KML polygon; linear-power medians converted to dB",
      acquisition_interval:{from:intervalStart,to:String(interval?.interval?.to||"")},
      worker_provider:statsResponse?.provider||null,worker_measured_at:statsResponse?.measuredAt||null,
      worker_elapsed_ms:statsResponse?.elapsedMs??null,raw_response_path:rawPath,raw_response_sha256:rawHash,
      config_sha256:config.config_sha256},
    raw_response_path:rawPath,raw_response_sha256:rawHash
  };
  const {error:insertErr}=await admin.from("audit_observations").insert(observation);
  if(insertErr)throw new Error("Observation persistence failed for "+date+": "+insertErr.message);
  saved++;
  acquisitionDiagnostics.push({date,status:"OBSERVATION_SAVED",rawResponsePath:rawPath,rawResponseSha256:rawHash});
}
for(const acq of chosen.acquisitions){if(!seenDates.has(acq.date)&&!missing.includes(acq.date)){missing.push(acq.date);acquisitionDiagnostics.push({date:acq.date,status:"NO_MATCHING_WORKER_INTERVAL",rawResponsePath:rawPath,rawResponseSha256:rawHash});}}
if(saved===0)throw new Error("ANVORA Worker returned "+intervals.length+" interval(s), but none matched the selected Copernicus catalogue acquisition dates with valid VV/VH statistics.");
const status=errors.length===0?"running":"failed";const summary={stage:"S1 acquisition extraction",scientific_status:"VALIDATION_ONLY",interpretation:"not_performed",boundary_version:boundary.version_no,boundary_sha256:boundary.source_sha256,config_sha256:config.config_sha256,processing_version:VERSION,orbit:selected,orbit_options:options,catalogue_candidate_count:items.length,acquisition_count:chosen.acquisitions.length,saved_observation_count:saved,missing_dates:missing,acquisition_errors:errors,acquisition_diagnostics:acquisitionDiagnostics,raw_response_hashes:rawHashes,full_polygon_used:true,centroid_or_buffer_used:false};const dataHash=await digest({run_id:run.id,summary,observation_hashes:rawHashes});const {error:updateErr}=await admin.from("audit_runs").update({status,completed_at:new Date().toISOString(),summary,data_sha256:dataHash}).eq("id",run.id);if(updateErr)throw new Error("Run status could not be finalized: "+updateErr.message);
return json({ok:status==="running",runId:run.id,status,fieldCode:field.field_code,monitoring:{from,to},boundary:{id:boundary.id,version:boundary.version_no,sha256:boundary.source_sha256,areaM2:boundary.area_m2,vertexCount:boundary.vertex_count},orbit:selected,orbitOptions:options,catalogueCandidateCount:items.length,acquisitionCount:chosen.acquisitions.length,savedObservations:saved,missingDates:missing,errors,scientificStatus:"VALIDATION_ONLY",interpretationPerformed:false,note:"S1 raw evidence extraction only. No drainage-event finding, calibrated moisture claim or methodology-compliance conclusion is produced."},status==="running"?200:502);
}catch(e){const message=String((e as Error).message||e).slice(0,700);await admin.from("audit_runs").update({status:"failed",completed_at:new Date().toISOString(),summary:{stage:"S1 acquisition extraction",scientific_status:"VALIDATION_ONLY",error:message,boundary_version:boundary.version_no,config_sha256:config.config_sha256}}).eq("id",run.id);return json({ok:false,runId:run.id,error:message,scientificStatus:"VALIDATION_ONLY"},502);}
});