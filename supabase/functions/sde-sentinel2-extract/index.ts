import { createClient } from "npm:@supabase/supabase-js@2.95.0";
const URL=Deno.env.get("SUPABASE_URL")??"",ANON=Deno.env.get("SUPABASE_ANON_KEY")??Deno.env.get("SUPABASE_PUBLISHABLE_KEY")??"",SERVICE=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??Deno.env.get("SUPABASE_SECRET_KEY")??"";
const ADMIN="3ea28d32-2c4c-4a95-8918-d80c71b0234a",VERSION="SDE-S2-P5D-POLYGON-1.0.0";
const SENTINEL2_EVALSCRIPT = `//VERSION=3
function setup() {
  return { input: [{ bands: ["B02","B04","B05","B08","B8A","B11","SCL","dataMask"] }],
    output: [{id:"ndvi",bands:1,sampleType:"FLOAT32"},{id:"ndmi",bands:1,sampleType:"FLOAT32"},{id:"ndre",bands:1,sampleType:"FLOAT32"},{id:"evi",bands:1,sampleType:"FLOAT32"},{id:"savi",bands:1,sampleType:"FLOAT32"},{id:"dataMask",bands:1}] };
}
function ratio(numerator,denominator){if(Math.abs(denominator)<0.000001)return 0;return numerator/denominator;}
function evaluatePixel(s){
  var clear=s.dataMask===1&&s.SCL!==3&&s.SCL!==8&&s.SCL!==9&&s.SCL!==10&&s.SCL!==11;
  if(!clear)return {ndvi:[0],ndmi:[0],ndre:[0],evi:[0],savi:[0],dataMask:[0]};
  var ndvi=ratio(s.B08-s.B04,s.B08+s.B04);
  var ndmi=ratio(s.B08-s.B11,s.B08+s.B11);
  var ndre=ratio(s.B8A-s.B05,s.B8A+s.B05);
  var evi=ratio(2.5*(s.B08-s.B04),s.B08+6*s.B04-7.5*s.B02+1);
  var savi=ratio(1.5*(s.B08-s.B04),s.B08+s.B04+0.5);
  return {ndvi:[ndvi],ndmi:[ndmi],ndre:[ndre],evi:[evi],savi:[savi],dataMask:[1]};
}`;
const TOKEN_URL="https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token";
const STATS_URL="https://sh.dataspace.copernicus.eu/statistics/v1";
async function copernicusToken(){
 const id=Deno.env.get("COPERNICUS_CLIENT_ID")||"",secret=Deno.env.get("COPERNICUS_CLIENT_SECRET")||"";
 if(!id||!secret)throw new Error("SDE Copernicus credentials are not configured.");
 const form=new URLSearchParams({grant_type:"client_credentials",client_id:id,client_secret:secret});
 const r=await fetch(TOKEN_URL,{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:form.toString()});
 const t=await r.text();let v:any={};try{v=t?JSON.parse(t):{};}catch{}
 if(!r.ok||!v.access_token)throw new Error("Copernicus OAuth authentication failed (HTTP "+r.status+"). Check the SDE credentials and Sentinel Hub access.");
 return v.access_token as string;
}
async function callStatistics(payload:any):Promise<any>{
 const token=await copernicusToken();
 const r=await fetch(STATS_URL,{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json",accept:"application/json"},body:JSON.stringify(payload)});
 const t=await r.text();let data:any={};try{data=t?JSON.parse(t):{};}catch{data={message:t.slice(0,1500)};}
 if(!r.ok)throw new Error("Copernicus Statistical API HTTP "+r.status+": "+String(data.error||data.message||"request failed").slice(0,400));
 return {status:"OK",provider:"copernicus-sentinel-hub",version:"SDE direct connector v1.0.0",measuredAt:new Date().toISOString(),satellite:payload.input.data[0].type,data};
}
const CORS={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const json=(v:unknown,s=200)=>new Response(JSON.stringify(v),{status:s,headers:CORS});
const dateOk=(v:any)=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+"T00:00:00Z"));
async function sha(v:string){const d=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v));return [...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,"0")).join("");}
Deno.serve(async(req:Request)=>{if(req.method==="OPTIONS")return new Response("ok",{headers:CORS});if(req.method!=="POST")return json({error:"Use POST."},405);if(!URL||!ANON||!SERVICE)return json({error:"SDE server configuration is incomplete."},500);const authorization=req.headers.get("Authorization")||"";if(!authorization.startsWith("Bearer "))return json({error:"Sign in required."},401);const auth=createClient(URL,ANON,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});const {data:u,error:ue}=await auth.auth.getUser();if(ue||!u?.user)return json({error:"Session invalid or expired."},401);if(u.user.id!==ADMIN)return json({error:"Not authorized for SDE."},403);let b:any;try{b=await req.json();}catch{return json({error:"Invalid JSON."},400);}const runId=String(b.runId||"");if(!runId)return json({error:"runId is required."},400);
const admin=createClient(URL,SERVICE,{auth:{persistSession:false,autoRefreshToken:false}});
const {data:run,error:re}=await admin.from("audit_runs").select("id,field_id,boundary_id,monitoring_start,monitoring_end,status,summary,model_id,model_version_snapshot,worker_versions").eq("id",runId).maybeSingle();if(re||!run)return json({error:"SDE audit run not found."},404);
if(run.status!=="running")return json({error:"This SDE run is not awaiting Sentinel-2 evidence. Current status: "+run.status},409);
const {data:model,error:me}=await admin.from("audit_model_registry").select("model_key,model_version,model_type,status").eq("id",run.model_id).single();
if(me||!model||model.model_key!=="sde-satellite-evidence-extraction"||model.model_version!=="1.0.0"||model.status!=="NOT_VALIDATED"||run.model_version_snapshot!=="1.0.0")return json({error:"Run does not carry the required versioned validation-only evidence extraction model."},409);
const {data:field}=await admin.from("audit_fields").select("id,field_code").eq("id",run.field_id).maybeSingle();
const {data:boundary}=await admin.from("audit_boundaries").select("id,geometry_geojson,geometry_bbox,source_sha256").eq("id",run.boundary_id).maybeSingle();
if(!field||!boundary?.geometry_geojson)return json({error:"Run boundary is unavailable."},422);
const geometry=boundary.geometry_geojson;if(!["Polygon","MultiPolygon"].includes(geometry.type))return json({error:"Boundary geometry is not polygonal."},422);
const coords:number[][]=[];const visit=(v:any)=>{if(!Array.isArray(v))return;if(v.length>=2&&typeof v[0]==="number"&&typeof v[1]==="number"){coords.push(v);return;}v.forEach(visit);};visit(geometry.coordinates);const xs=coords.map(x=>x[0]),ys=coords.map(x=>x[1]);const bbox=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];if(!coords.length||bbox[0]>=bbox[2]||bbox[1]>=bbox[3])return json({error:"Boundary bbox is invalid."},422);
const from=run.monitoring_start,to=run.monitoring_end;const lat=(bbox[1]+bbox[3])/2;const request:any={input:{bounds:{bbox,geometry,properties:{crs:"http://www.opengis.net/def/crs/OGC/1.3/CRS84"}},data:[{type:"sentinel-2-l2a",dataFilter:{maxCloudCoverage:20,mosaickingOrder:"leastCC"}}]},aggregation:{timeRange:{from:new Date(from+"T00:00:00.000Z").toISOString(),to:new Date(to+"T23:59:59.999Z").toISOString()},aggregationInterval:{of:"P5D"},resx:10/(111320*Math.cos(lat*Math.PI/180)),resy:10/110574},calculations:{default:{statistics:{default:{percentiles:{k:[10,50,90]}}}}},acquisition:{plotId:field.field_code,acquisitionId:null,acquisitionDateTime:null,requestedBbox:bbox},requestedAt:new Date().toISOString(),clientVersion:VERSION};
try{const providerRequest=structuredClone(request);providerRequest.input.data=[{type:"sentinel-2-l2a",dataFilter:{maxCloudCoverage:20,mosaickingOrder:"leastCC"}}];providerRequest.aggregation.evalscript=SENTINEL2_EVALSCRIPT;const providerPayload={input:providerRequest.input,aggregation:providerRequest.aggregation,calculations:providerRequest.calculations};const body=await callStatistics(providerPayload);
const intervals=Array.isArray(body?.data?.data)?body.data.data:[];if(!intervals.length)return json({error:"No dated Sentinel-2 intervals were returned."},502);
const rawText=JSON.stringify({request:providerRequest,providerRequest:providerPayload,response:body,normalizationVersion:VERSION,boundaryId:boundary.id,boundarySha256:boundary.source_sha256});const hash=await sha(rawText);const path=run.id+"/S2/intervals-"+hash.slice(0,12)+".json";const {error:uploadError}=await admin.storage.from("audit-evidence").upload(path,new Blob([rawText],{type:"application/json"}),{contentType:"application/json",upsert:false});if(uploadError)return json({error:"Could not retain raw S2 provider response: "+uploadError.message},500);
const keys=["ndvi","ndmi","ndre","evi","savi"];const rows:any[]=[];for(const item of intervals){const interval=item.interval||{};const start=interval.from||null,end=interval.to||null;if(!start||String(start).slice(0,10)<from||String(start).slice(0,10)>to)continue;const indices:any={};for(const key of keys){const band=item.outputs?.[key]?.bands?.B0;const st=band?.stats||band||{};const n=(v:any)=>v===null||v===undefined||v===""||!Number.isFinite(Number(v))?null:Number(v);indices[key]={mean:n(st.mean),median:n(st["50.0"]??st.percentiles?.["50.0"]??st.median),p10:n(st["10.0"]??st.percentiles?.["10.0"]),p90:n(st["90.0"]??st.percentiles?.["90.0"]),sampleCount:n(st.sampleCount),noDataCount:n(st.noDataCount)};}
if(!keys.some(k=>indices[k].mean!==null))continue;
const sample=indices.ndvi.sampleCount,nodata=indices.ndvi.noDataCount,valid=sample!==null&&nodata!==null&&sample>=nodata?sample-nodata:null;const geometryPixels=Number(body.data?.geometryPixelCount??body.geometryPixelCount??item.geometryPixelCount??0);const q=[];if(valid===null)q.push("PIXEL_COUNTS_UNAVAILABLE");if(valid===0)q.push("NO_VALID_PIXELS_REPORTED");if(!Number.isFinite(geometryPixels)||geometryPixels<=0)q.push("GEOMETRY_PIXEL_COUNT_UNAVAILABLE");if(valid!==null&&Number.isFinite(geometryPixels)&&geometryPixels>0&&valid>geometryPixels)q.push("PIXEL_COUNT_INCONSISTENT");const coverage=valid!==null&&Number.isFinite(geometryPixels)&&geometryPixels>0&&valid<=geometryPixels?valid/geometryPixels:null;if(coverage!==null&&coverage<0.5)q.push("LOW_VALID_PIXEL_COVERAGE_LT_50_PERCENT");else if(coverage!==null&&coverage<0.8)q.push("LIMITED_VALID_PIXEL_COVERAGE_50_TO_80_PERCENT");
rows.push({run_id:run.id,sensor:"S2",acquisition_key:"S2-P5D:"+start+"/"+end,product_name:"Sentinel-2 L2A five-day aggregation composite",provider:String(body.provider||"Copernicus Sentinel Hub via Seed Intelligence EO Worker"),acquired_at:null,aggregation_start:start,aggregation_end:end,processing_version:VERSION,indices,valid_pixel_count:valid,no_data_pixel_count:coverage!==null&&valid!==null?Math.max(0,geometryPixels-valid):null,valid_pixel_fraction:coverage!==null?Number(coverage.toFixed(6)):null,quality_flags:q,raw_response_path:path,raw_response_sha256:hash,provider_metadata:{temporal_support:"P5D_AGGREGATION_INTERVAL_NOT_SINGLE_ACQUISITION",spatial_scope:"complete_registered_kml_polygon",geometry_pixel_count:Number.isFinite(geometryPixels)&&geometryPixels>0?geometryPixels:null,provider_sample_count:sample,provider_no_data_count:nodata,coverage_denominator:"geometry_pixel_count",coverage_fraction:coverage,coverage_flag_policy:"LOW_LT_50_PERCENT; LIMITED_50_TO_80_PERCENT; VALIDATION_ONLY_NOT_CALIBRATED",cloud_filter_percent:20,worker_timestamp:body.timestamp||null,measured_at:body.measuredAt||null,raw_response_sha256:hash,config_boundary_sha256:boundary.source_sha256}});
}
if(!rows.length)return json({error:"Sentinel-2 response did not contain usable NDVI/NDMI/NDRE/EVI/SAVI statistics."},502);
const {error:insertError}=await admin.from("audit_observations").insert(rows);if(insertError)return json({error:"Could not persist S2 interval observations: "+insertError.message},500);
const updatedSummary={...(run.summary||{}),sentinel2:{status:"captured",aggregation:"P5D",observation_count:rows.length,raw_response_path:path,raw_response_sha256:hash,normalization_version:VERSION,temporal_semantics:"aggregation interval, not a single acquisition"}};const {error:updateError}=await admin.from("audit_runs").update({status:"completed",completed_at:new Date().toISOString(),summary:updatedSummary}).eq("id",run.id);if(updateError)return json({error:"S2 observations saved but run metadata update failed: "+updateError.message},500);
return json({ok:true,runId,fieldCode:field.field_code,aggregation:"P5D",observationCount:rows.length,observations:rows.map(x=>({start:x.aggregation_start,end:x.aggregation_end,indices:x.indices,qualityFlags:x.quality_flags})),rawResponsePath:path,rawResponseSha256:hash,scientificStatus:"VALIDATION_ONLY",note:"These are five-day aggregation intervals, not individual Sentinel-2 acquisitions."});
}catch(e){return json({error:String((e as Error).message||e).slice(0,700)},502);}
});