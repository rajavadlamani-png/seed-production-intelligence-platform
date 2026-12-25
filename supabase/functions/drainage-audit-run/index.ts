import { createClient } from "npm:@supabase/supabase-js@2.95.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY") ?? "";
const S2_WORKER = "https://seed-intelligence-eo.raja-vadlamani.workers.dev/api/sentinel2";
const CRS84 = "http://www.opengis.net/def/crs/OGC/1.3/CRS84";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: CORS });
}
function validDate(value: unknown) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value + "T00:00:00Z"));
}
function geometryBbox(geometry: any) {
  if (geometry?.type === "Feature") geometry = geometry.geometry;
  if (geometry?.type === "FeatureCollection") {
    if (geometry.features?.length !== 1) throw new Error("Expected exactly one authoritative field polygon.");
    geometry = geometry.features[0]?.geometry;
  }
  if (!["Polygon", "MultiPolygon"].includes(String(geometry?.type)) || !Array.isArray(geometry.coordinates)) {
    throw new Error("The field boundary must be a GeoJSON Polygon or MultiPolygon.");
  }
  const pairs: number[][] = [];
  const visit = (v: any) => {
    if (!Array.isArray(v)) return;
    if (v.length >= 2 && typeof v[0] === "number" && typeof v[1] === "number") pairs.push([v[0],v[1]]);
    else v.forEach(visit);
  };
  visit(geometry.coordinates);
  if (!pairs.length) throw new Error("The field polygon has no coordinates.");
  const xs = pairs.map(p=>p[0]), ys = pairs.map(p=>p[1]);
  const bbox = [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
  if (!bbox.every(Number.isFinite) || bbox[0]>=bbox[2] || bbox[1]>=bbox[3]) throw new Error("The field polygon bounding envelope is invalid.");
  return { geometry, bbox };
}
async function sha256(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");
}

const S2_NORMALIZATION_VERSION = "S2-P5D-INDEX-STATS-1.0";
function normalizeSentinel2(body:any, from:string, to:string) {
  const intervals=Array.isArray(body?.data?.data)?body.data.data:[];
  const keys=["ndvi","ndmi","ndre","evi","savi"];
  const value=(stats:any,key:string)=>{
    const v=stats?.[key];
    return v!==undefined&&v!==null&&v!==""&&Number.isFinite(Number(v))?Number(v):null;
  };
  const observations=intervals.map((item:any)=>{
    const interval=item?.interval||{};
    const intervalFrom=interval.from||null,intervalTo=interval.to||null;
    const date=String(intervalFrom||"").slice(0,10);
    const indices:any={};
    for(const key of keys){
      const band=item?.outputs?.[key]?.bands?.B0;
      const stats=band?.stats||band||{};
      indices[key]={
        mean:value(stats,"mean"),
        median:value(stats,"50.0")??value(stats?.percentiles,"50.0")??value(stats,"median"),
        min:value(stats,"min"),max:value(stats,"max"),
        sampleCount:value(stats,"sampleCount"),noDataCount:value(stats,"noDataCount")
      };
    }
    return {date,intervalFrom,intervalTo,indices};
  }).filter((o:any)=>o.date&&o.date>=from&&o.date<=to);
  const indicesAvailable=keys.filter(key=>observations.some((o:any)=>o.indices[key].mean!==null));
  if(!observations.length||!indicesAvailable.length)throw new Error("Sentinel-2 response did not contain usable dated index statistics.");
  return {
    normalizationVersion:S2_NORMALIZATION_VERSION,
    worker:"seed-intelligence-eo",provider:body?.provider||null,status:body?.status||null,
    measuredAt:body?.measuredAt||null,providerResponseTimestamp:body?.timestamp||null,
    from,to,spatialScope:"full_field_boundary_polygon",
    geometryPixelCount:body?.data?.geometryPixelCount??body?.geometryPixelCount??null,
    intervalCount:observations.length,indicesAvailable,observations,
    requestContract:"FIELD-APPLICATION-SENTINEL2-P5D-FIELD-POLYGON-1.1"
  };
}

async function requestSentinel2(field: any, from: string, to: string) {
  const { geometry, bbox } = geometryBbox(field.boundaryGeoJSON);
  const centerLat = (bbox[1]+bbox[3])/2;
  const request = {
    input: {
      bounds: { bbox, geometry, properties: { crs: CRS84 } },
      data: [{ type: "sentinel-2-l2a", dataFilter: { maxCloudCoverage: 20, mosaickingOrder: "leastCC" } }]
    },
    aggregation: {
      timeRange: { from: new Date(from+"T00:00:00.000Z").toISOString(), to: new Date(to+"T23:59:59.999Z").toISOString() },
      aggregationInterval: { of: "P5D" },
      resx: 10/(111320*Math.cos(centerLat*Math.PI/180)),
      resy: 10/110574
    },
    calculations: { default: { statistics: { default: { percentiles: { k: [10,50,90] } } } } },
    acquisition: { plotId: String(field.fieldNo || field.fieldId), acquisitionId: null, acquisitionDateTime: null, requestedBbox: bbox },
    requestedAt: new Date().toISOString(),
    clientVersion: "SEED-PRODUCTION-MONITOR-EO-0.3"
  };
  const response = await fetch(S2_WORKER, {
    method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json" },
    body: JSON.stringify(request)
  });
  const raw = await response.text();
  let body: any;
  try { body = raw ? JSON.parse(raw) : {}; } catch { throw new Error("Sentinel-2 Worker returned non-JSON HTTP "+response.status); }
  if (!response.ok) throw new Error("Sentinel-2 Worker HTTP "+response.status+": "+String(body?.error||body?.message||"Request failed").slice(0,300));
  const intervals = Array.isArray(body?.data?.data) ? body.data.data : [];
  if (!intervals.length) throw new Error("Sentinel-2 provider returned no dated intervals for the selected field and period.");
  return { request, response: body, bbox };
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Use POST." },405);
  if (!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY) return json({ error: "Supabase server configuration is incomplete." },500);
  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return json({ error: "Sign in to run a drainage audit." },401);
  const auth = createClient(SUPABASE_URL,ANON_KEY,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:authData,error:authError}=await auth.auth.getUser();
  if(authError||!authData?.user)return json({error:"Your session is invalid or expired. Sign in again."},401);
  let body:any; try{body=await req.json();}catch{return json({error:"Request body must be valid JSON."},400);}
  const fieldIds=Array.isArray(body.fieldIds)?[...new Set(body.fieldIds.map(String))]:[];
  const from=body.from,to=body.to;
  if(!fieldIds.length||fieldIds.length>5)return json({error:"Select between one and five fields."},400);
  if(!validDate(from)||!validDate(to)||from>to)return json({error:"Choose a valid date range."},400);
  if((Date.parse(to+"T00:00:00Z")-Date.parse(from+"T00:00:00Z"))/86400000>365)return json({error:"The date range cannot exceed 365 days."},400);

  const admin=createClient(SUPABASE_URL,SERVICE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:memberships,error:membershipError}=await admin.from("company_memberships").select("company_id").eq("user_id",authData.user.id).eq("status","active");
  if(membershipError)return json({error:"Could not verify company access."},500);
  const companyIds=[...new Set((memberships||[]).map((m:any)=>m.company_id))];
  const {data:fields,error:fieldError}=await admin.from("beta_field_records").select("id,company_id,field_no").in("id",fieldIds);
  if(fieldError)return json({error:"Could not load selected field records."},500);
  if(!fields||fields.length!==fieldIds.length||fields.some((f:any)=>!companyIds.includes(f.company_id)))return json({error:"One or more selected fields are unavailable in your company workspace."},403);
  const companies=new Set(fields.map((f:any)=>f.company_id));
  if(companies.size!==1)return json({error:"Select fields from one company workspace at a time."},400);

  const auditRunId=crypto.randomUUID();
  const requestedAt=new Date().toISOString();
  const s1Response=await fetch(SUPABASE_URL+"/functions/v1/s1-backscatter-audit",{
    method:"POST",
    headers:{"Authorization":authorization,"apikey":ANON_KEY,"Content-Type":"application/json","Accept":"application/json"},
    body:JSON.stringify({fieldIds,from,to,bufferM:0,relativeOrbit:body.relativeOrbit??null,orbitDirection:body.orbitDirection??null})
  });
  const s1Raw=await s1Response.text();
  let s1:any;try{s1=s1Raw?JSON.parse(s1Raw):{};}catch{return json({error:"Sentinel-1 extraction returned a non-JSON response."},502);}
  if(!s1Response.ok||!s1?.ok)return json({error:s1?.error||"Fresh Sentinel-1 extraction failed.",details:s1?.details||[],auditRunId},502);

  const outputFields:any[]=[];
  const inserts:any[]=[];
  const fieldMap=new Map(fields.map((f:any)=>[String(f.id),f]));
  for(const field of (s1.fields||[])){
    const s2RequestedAt=new Date().toISOString();
    let s2:any=null,s2Error:string|null=null;
    try{s2=await requestSentinel2(field,from,to);}catch(e){s2Error=String((e as Error)?.message||e).slice(0,500);}
    const dbField=fieldMap.get(String(field.fieldId));
    if(!dbField){return json({error:"The extracted field did not match the authorized field set.",auditRunId},403);}
    const s1Evidence={
      provider:"Copernicus Data Space / Sentinel Hub Statistics API via ANVORA Worker",
      requestedAt:field.sentinel1RequestedAt||null,
      measuredAt:field.sentinel1MeasuredAt||null,
      providerResponseTimestamp:field.sentinel1ProviderTimestamp||null,
      request:field.sentinel1Request||null,
      response:field.sentinel1ProviderResponse||null,
      extracted:field
    };
    let s2Normalized:any=null;
    if(s2) {
      try{s2Normalized=normalizeSentinel2(s2.response,from,to);}catch(e){s2Error=String((e as Error)?.message||e).slice(0,500);}
    }
    const s2Evidence=s2?{
      provider:s2.response?.provider||"Copernicus Sentinel Hub via Seed Intelligence EO Worker",
      requestedAt:s2.request.requestedAt,
      measuredAt:s2.response?.measuredAt||null,
      providerResponseTimestamp:s2.response?.timestamp||null,
      request:s2.request,response:s2.response,error:s2Error
    }:{
      provider:"Copernicus Sentinel Hub via Seed Intelligence EO Worker",
      requestedAt:s2RequestedAt,measuredAt:null,providerResponseTimestamp:null,request:null,response:{error:s2Error},error:s2Error
    };
    const evidencePayload={auditRunId,companyId:dbField.company_id,fieldId:field.fieldId,fieldNo:field.fieldNo,createdBy:authData.user.id,requestedAt,from,to,boundaryVersionId:field.boundary?.boundaryVersionId||null,boundarySource:field.boundary?.boundarySource||null,boundaryGeoJSON:field.boundaryGeoJSON,sentinel1:s1Evidence,sentinel2:s2Evidence,sentinel2Normalized:s2Normalized};
    const hash=await sha256(evidencePayload);
    const status=s2&&!s2Error?"completed":"partial";
    const {data:inserted,error:insertError}=await admin.from("drainage_audit_runs").insert({
      audit_run_id:auditRunId,company_id:dbField.company_id,field_record_id:field.fieldId,field_no:field.fieldNo,
      created_by:authData.user.id,requested_at:requestedAt,completed_at:new Date().toISOString(),
      date_from:from,date_to:to,status,boundary_version_id:field.boundary?.boundaryVersionId||null,
      boundary_geojson:field.boundaryGeoJSON,sentinel1_provider:s1Evidence.provider,
      sentinel1_requested_at:s1Evidence.requestedAt,sentinel1_measured_at:s1Evidence.measuredAt,
      sentinel1_response:s1Evidence,sentinel2_provider:s2Evidence.provider,
      sentinel2_requested_at:s2Evidence.requestedAt,sentinel2_measured_at:s2Evidence.measuredAt,
      sentinel2_response:s2Evidence,sentinel2_observations:s2Normalized,
      evidence_sha256:hash,
      processing_metadata:{sentinel1ProcessingVersion:s1.processingVersion||null,boundarySource:field.boundary?.boundarySource||null,sentinel2RequestContract:"FIELD-APPLICATION-SENTINEL2-P5D-FIELD-POLYGON-1.1",sentinel2NormalizationVersion:s2Normalized?.normalizationVersion||null,dateFrom:from,dateTo:to}
    }).select("id").single();
    if(insertError)return json({error:"Satellite extraction succeeded, but immutable audit evidence could not be retained: "+insertError.message,auditRunId},500);
    outputFields.push({...field,auditRunId,auditEvidenceId:inserted.id,evidenceSha256:hash,
      sentinel2Request:s2?.request||null,sentinel2ProviderResponse:s2?.response||null,sentinel2Observations:s2Normalized,
      sentinel2RequestedAt:s2Evidence.requestedAt,sentinel2MeasuredAt:s2Evidence.measuredAt,
      sentinel2Error:s2Error,sentinel2SpatialScope:"full_field_boundary_polygon"});
  }
  const resultStatus=outputFields.length===fieldIds.length&&outputFields.every(f=>!f.sentinel2Error)?"completed":"partial";
  return json({...s1,auditRunId,auditRequestedAt:requestedAt,auditStatus:resultStatus,fields:outputFields,
    auditEvidence:{storage:"public.drainage_audit_runs",immutable:true,hashAlgorithm:"SHA-256",note:"Fresh provider responses and request metadata retained per field. Satellite acquisition/measurement timestamps are distinct from audit request time."}});
});
