import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, AUTHORIZED_USER_ID } from "../config.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const requestId = params.get("request_id");
let accessToken = null, refreshToken = null;
let request = null, field = null, boundary = null, baseline = null, model = null, sdeRuns = [];
let ndviTrend = null, ndviRows = [], ndviStoreReady = false;

const authHeaders = () => ({ apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: "Bearer " + accessToken });
function show(text, error=false){$("report-message").textContent=text;$("report-message").classList.toggle("error",error);}

async function authPost(path, body) {
  const response = await fetch(SUPABASE_URL + "/auth/v1/" + path, {
    method:"POST",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,"Content-Type":"application/json"},body:JSON.stringify(body)
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.msg||data.message||"Authentication failed.");
  return data;
}
async function currentUser(){
  const response=await fetch(SUPABASE_URL+"/auth/v1/user",{headers:authHeaders()});
  if(!response.ok)throw new Error("Session expired. Return to the Audit Workbench and sign in again.");
  const user=await response.json();
  if(user?.id!==AUTHORIZED_USER_ID)throw new Error("This account is not authorised for the audit workspace.");
  return user;
}
async function refresh(){
  const data=await authPost("token?grant_type=refresh_token",{refresh_token:refreshToken});
  accessToken=data.access_token;refreshToken=data.refresh_token;
  sessionStorage.setItem("sda_session",JSON.stringify({access_token:accessToken,refresh_token:refreshToken}));
}
async function api(url,options={}){
  let response=await fetch(url,{...options,headers:{...authHeaders(),...(options.headers||{})}});
  if(response.status===401&&refreshToken){await refresh();response=await fetch(url,{...options,headers:{...authHeaders(),...(options.headers||{})}});}
  return response;
}
async function rest(path,options={}){
  const response=await api(SUPABASE_URL+"/rest/v1/"+path,{...options,headers:{"Content-Type":"application/json",...(options.headers||{})}});
  const body=await response.text();if(!response.ok)throw new Error(body||"Database request failed.");
  return body?JSON.parse(body):null;
}

async function load(){
  if(!requestId)throw new Error("No SOC audit request ID was supplied.");
  const saved=JSON.parse(sessionStorage.getItem("sda_session")||"null");
  if(!saved?.access_token||!saved?.refresh_token)throw new Error("Sign in through the Audit Workbench first.");
  accessToken=saved.access_token;refreshToken=saved.refresh_token;
  try {
    await currentUser();
  } catch (validationError) {
    // Reuse the existing administrator refresh token if only the access token expired.
    await refresh();
    await currentUser();
  }

  const rows=await rest("soc_audit_requests?id=eq."+encodeURIComponent(requestId)+"&select=*&limit=1");
  request=rows?.[0];if(!request)throw new Error("SOC audit request was not found.");
  const [fields,boundaries,baselines,models,runs]=await Promise.all([
    rest("audit_fields?id=eq."+encodeURIComponent(request.field_id)+"&select=*&limit=1"),
    rest("audit_boundaries?id=eq."+encodeURIComponent(request.boundary_id)+"&select=*&limit=1"),
    rest("soc_baseline_results?request_id=eq."+encodeURIComponent(request.id)+"&select=*&order=processed_at.desc&limit=1"),
    rest("soc_model_runs?request_id=eq."+encodeURIComponent(request.id)+"&select=*&order=created_at.desc&limit=1"),
    rest("audit_runs?field_id=eq."+encodeURIComponent(request.field_id)+"&select=id,monitoring_start,monitoring_end,status,finding,summary,requested_at,completed_at&order=requested_at.desc&limit=20")
  ]);
  field=fields?.[0];boundary=boundaries?.[0];baseline=baselines?.[0]||null;model=models?.[0]||null;sdeRuns=runs||[];
  if(!field||!boundary)throw new Error("The linked field or boundary record could not be loaded.");

  $("request-summary").textContent="Request "+request.id+" · "+request.audit_mode+" · "+request.status;
  $("report-project").textContent=request.project_id||"No project linked";
  $("report-field").textContent=field.field_code;
  $("report-boundary").textContent="v"+boundary.version_no;
  $("report-preference").textContent=request.report_preference||"SOC report";
  const select=$("sde-run-select");select.replaceChildren(new Option("Select a completed SDE run",""));
  for(const run of sdeRuns)select.append(new Option(
    (run.monitoring_start||"")+" to "+(run.monitoring_end||"")+" · "+run.status+" · "+String(run.id).slice(0,8),
    run.id
  ));
  if(request.sde_run_id)select.value=request.sde_run_id;
  try {
    const evidence = await loadNdviEvidence();
    ndviRows = evidence.rows;
    ndviTrend = evidence.trend;
    ndviStoreReady = true;
    if (ndviRows.length) applyNdviTrendToReport();
    $("ndvi-progress").textContent = ndviRows.length
      ? "Saved Copernicus observations: " + ndviRows.length + ". Trend status: " + ndviTrend.status + "."
      : "No Copernicus observations have been retrieved for this request yet.";
  } catch (error) {
    ndviStoreReady = false;
    $("ndvi-progress").textContent = "Vegetation history is awaiting the SOC database migration: " + error.message;
  }
  $("run-ndvi").disabled = !ndviStoreReady || !boundary.geometry_geojson;
  updateReadiness();
  $("run-baseline").disabled = !boundary.geometry_geojson;
  $("run-baseline").textContent = baseline ? "Re-run OpenLandMap baseline" : "Run OpenLandMap baseline";
  select.addEventListener("change",updateReadiness);
}


async function loadNdviEvidence() {
  const rows = await rest(
    "soc_vegetation_observations?request_id=eq." + encodeURIComponent(request.id) +
    "&select=interval_start,interval_end,ndvi_mean,valid_pixel_count,spatial_support_status,processing_version,created_at&order=interval_start.asc,created_at.desc&limit=4000"
  );
  const { calculateIndicativeVegetationTrend } = await import("./soc-engine/ndvi-trend.js");
  const latestByInterval = new Map();
  for (const row of rows || []) {
    const key = String(row.interval_start || "") + "|" + String(row.interval_end || "");
    if (!latestByInterval.has(key)) latestByInterval.set(key, row);
  }
  const deduplicated = [...latestByInterval.values()];
  const mapped = deduplicated.map((row) => ({
    date: String(row.interval_start || "").slice(0, 10),
    ndvi: row.ndvi_mean,
    quality_status: Number(row.valid_pixel_count) >= 3 ? "AVAILABLE" : "REJECTED"
  }));
  return {
    rows: deduplicated,
    trend: calculateIndicativeVegetationTrend(mapped)
  };
}

function applyNdviTrendToReport() {
  if (!ndviTrend) return;
  const evidence = {
    source_name: "Copernicus Land Monitoring Service NDVI 300 m 10-daily",
    product_version: "V3",
    collection_id: "6303088f-3c19-4967-9038-119267c6d090",
    first_year: ndviTrend.first_year ?? null,
    last_year: ndviTrend.last_year ?? null,
    annual_slope_ndvi_per_year: ndviTrend.annual_slope_ndvi_per_year,
    first_to_last_change_ndvi: ndviTrend.first_to_last_change_ndvi,
    interpretation: ndviTrend.interpretation || ndviTrend.status,
    annual_summaries: ndviTrend.annual_summaries || [],
    observation_count: ndviRows.length,
    rejected_observation_count: ndviTrend.rejected_observation_count || 0,
    status: ndviTrend.status,
    processing_versions: [...new Set(ndviRows.map((row) => row.processing_version))]
  };
  model = {
    ...(model || {}),
    input_provenance: {
      ...(model?.input_provenance || {}),
      ndvi_trend: evidence
    }
  };
}

$("run-ndvi").addEventListener("click", async () => {
  if (!request?.id || !ndviStoreReady) {
    show("The SOC vegetation-observation table is not ready. Apply the reviewed SOC schema migration first.", true);
    return;
  }
  const button = $("run-ndvi");
  button.disabled = true;
  const today = new Date().toISOString().slice(0, 10);
  const currentYear = Number(today.slice(0, 4));
  try {
    for (let year = 2014; year <= currentYear; year++) {
      const from = year === 2014 ? "2014-01-21" : String(year) + "-01-01";
      const to = year === currentYear ? today : String(year) + "-12-31";
      $("ndvi-progress").textContent = "Retrieving Copernicus NDVI V3: " + from + " to " + to + "…";
      const response = await api(SUPABASE_URL + "/functions/v1/copernicus-ndvi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: request.id, from, to })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Copernicus request failed (" + response.status + ").");
      $("ndvi-progress").textContent = "Completed " + year + ": " +
        result.providerIntervalCount + " intervals returned; " +
        result.newlySavedCount + " new observations saved.";
    }
    const evidence = await loadNdviEvidence();
    ndviRows = evidence.rows;
    ndviTrend = evidence.trend;
    applyNdviTrendToReport();
    $("ndvi-progress").textContent = "Copernicus history retrieval complete. " +
      ndviRows.length + " saved dekadal observations; trend status: " + ndviTrend.status + ".";
    show("Vegetation history retrieved and saved. This is contextual NDVI evidence only; no SOC stock-change value is calculated.");
    updateReadiness();
  } catch (error) {
    show(error.message || "Copernicus vegetation history retrieval failed.", true);
    $("ndvi-progress").textContent = "Retrieval stopped. Any completed yearly chunks remain saved; retrying is safe because interval records are deduplicated.";
  } finally {
    button.disabled = !ndviStoreReady;
    button.textContent = "Fetch Copernicus vegetation history";
  }
});

function dateOnly(value){
  if(!value)return null;
  const date=String(value).slice(0,10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date)?date:null;
}

$("run-baseline").addEventListener("click",async()=>{
  if(!boundary?.geometry_geojson){show("The registered KML boundary geometry is unavailable.",true);return;}
  const button=$("run-baseline");
  button.disabled=true;button.textContent="Resolving source and processing raster…";
  show("Fetching the OpenLandMap STAC item. The browser will read only the raster window intersecting this registered field.");
  try{
    await rest("soc_audit_requests?id=eq."+encodeURIComponent(request.id),{
      method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({status:"BASELINE_RUNNING",failure_reason:null})
    });
    request.status="BASELINE_RUNNING";
    const { fetchOpenLandMapSocItem, processOpenLandMapSocBaseline } = await import("./soc-engine/baseline-processing.js");
    const {item,resolved,itemUrl}=await fetchOpenLandMapSocItem();
    const result=await processOpenLandMapSocBaseline({
      geometry:boundary.geometry_geojson,
      stacItem:item,
      resolvedAssets:resolved,
      minimumCoverage:Number(request.minimum_valid_coverage||0.95)
    });
    const blocked=result.status==="BLOCKED_LOW_COVERAGE";
    const payload={
      request_id:request.id,
      dataset_collection_id:resolved.collectionId,
      dataset_item_id:resolved.itemId,
      dataset_version:resolved.sourceMetadata.itemVersion,
      dataset_period_start:dateOnly(resolved.periodStart),
      dataset_period_end:dateOnly(resolved.periodEnd),
      mean_asset_key:resolved.assets.mean30m.key,
      uncertainty_p16_asset_key:resolved.assets.p16_120m.key,
      uncertainty_p84_asset_key:resolved.assets.p84_120m.key,
      mean_asset_resolution_m:30,
      uncertainty_asset_resolution_m:120,
      depth_top_cm:0,
      depth_bottom_cm:30,
      mean_soc_density_kg_m3:result.meanSocDensityKgM3,
      valid_coverage_fraction:result.validCoverageFraction,
      valid_pixel_count:result.validPixelCount,
      field_area_m2:result.fieldAreaM2,
      baseline_soc_stock_t_ha:result.baselineSocStockTHa,
      baseline_soc_stock_covered_area_t_c:result.baselineSocStockCoveredAreaTC,
      baseline_soc_stock_total_t_c:result.baselineSocStockTotalTC,
      whole_field_total_available:result.wholeFieldTotalAvailable,
      area_weighting_method:result.processing.method,
      stock_conversion_method:"SOC_DENSITY_KG_M3_X_0_30_M_X_10_T_HA",
      uncertainty_interpretation:"120 m provider p16/p84 assets are recorded as context only; no 30 m uncertainty or field confidence interval is inferred.",
      data_sha256:result.processing.dataSha256,
      processing_config_sha256:result.processing.processingConfigSha256,
      result_status:blocked?"BLOCKED_LOW_COVERAGE":"PROVISIONAL",
      quality_flags:blocked?["VALID_DATA_COVERAGE_BELOW_THRESHOLD"]:[],
      limitations:result.limitations,
      source_metadata:{
        item_url:itemUrl,
        item_license:resolved.sourceMetadata.license,
        providers:resolved.sourceMetadata.providers,
        item_version:resolved.sourceMetadata.itemVersion,
        mean_asset_href:resolved.assets.mean30m.href,
        raster_crs:result.source.rasterCrs,
        raster_resolution:result.source.rasterResolution,
        raster_window:result.source.rasterWindow,
        band_metadata:result.source.bandMetadata,
        processing:result.processing
      }
    };
    const saved=await rest("soc_baseline_results",{
      method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify([payload])
    });
    baseline=saved?.[0]||payload;
    await rest("soc_audit_requests?id=eq."+encodeURIComponent(request.id),{
      method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({
        status:blocked?"BLOCKED":"BASELINE_READY",
        source_item_id:resolved.itemId,
        baseline_period_start:dateOnly(resolved.periodStart),
        baseline_period_end:dateOnly(resolved.periodEnd),
        failure_reason:null
      })
    });
    request.status=blocked?"BLOCKED":"BASELINE_READY";
    show(blocked
      ?"Baseline extraction completed, but valid raster coverage is below the required threshold. Stock outputs are blocked."
      :"Provisional OpenLandMap baseline saved. This is a modelled gridded-soil baseline, not a laboratory measurement.");
    button.textContent="Re-run OpenLandMap baseline";
    updateReadiness();
  }catch(error){
    try{
      await rest("soc_audit_requests?id=eq."+encodeURIComponent(request.id),{
        method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({status:"FAILED",failure_reason:String(error.message||error).slice(0,2000)})
      });
      request.status="FAILED";
    }catch(statusError){console.error("Could not record SOC baseline failure status:",statusError);}
    show(error.message||"OpenLandMap baseline processing failed.",true);
  }finally{
    button.disabled=false;
    if(!baseline)button.textContent="Retry OpenLandMap baseline";
    updateReadiness();
  }
});

function selectedRun(){return sdeRuns.find((run)=>run.id===$("sde-run-select").value)||null;}
function updateReadiness(){
  const run=selectedRun();
  const socReady=!!baseline&&baseline.result_status!=="BLOCKED_LOW_COVERAGE"&&Number(baseline.valid_coverage_fraction)>=Number(request.minimum_valid_coverage||0.95);
  const sdeReady=!!run&&String(run.status).toLowerCase()==="completed";
  const both=request?.audit_mode==="BOTH";
  const ready=socReady&&(!both||sdeReady);
  $("generate-report").disabled=!ready;
  let text="SOC baseline: "+(baseline?"available":"pending")+". Vegetation evidence: "+(ndviTrend?(ndviTrend.status+" from "+ndviRows.length+" dekadal records"):"not yet retrieved")+". NDVI is not converted into SOC stock change.";
  if(both)text+=" Single Drainage run: "+(run?run.status:"not selected")+".";
  if(ready)text+=" Required evidence is available for the selected report preference.";
  else text+=" Report generation remains disabled until the required audit results are complete.";
  $("report-readiness").textContent=text;
}

$("generate-report").addEventListener("click",async()=>{
  const run=selectedRun();
  if(!baseline){show("A valid SOC baseline is required before report generation.",true);return;}
  const button=$("generate-report");button.disabled=true;button.textContent="Generating report…";
  try{
    if(request.audit_mode==="BOTH"){
      if(!run||String(run.status).toLowerCase()!=="completed")throw new Error("Select a completed Single Drainage audit run.");
      await rest("soc_audit_requests?id=eq."+encodeURIComponent(request.id),{
        method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({sde_run_id:run.id})
      });
      const observations=await rest("audit_observations?run_id=eq."+encodeURIComponent(run.id)+"&select=sensor,acquired_at,aggregation_start,aggregation_end,product_name,acquisition_key,vv_median_db,vh_median_db,indices,quality_flags&order=acquired_at.asc&limit=2000");
      if(request.report_preference==="COMBINED"){
        await window.combinedAuditPdfGenerate({request,field,boundary,baseline,model,sdeRun:run,sdeObservations:observations||[]});
        show("Combined Single Drainage + SOC report generated.");
      }else{
        await window.sdePdfGenerate({run,field,boundary,observations:observations||[]});
        await window.socPdfGenerate({request,field,boundary,baseline,model});
        show("Separate Single Drainage and SOC reports generated.");
      }
    }else{
      await window.socPdfGenerate({request,field,boundary,baseline,model});
      show("SOC audit report generated.");
    }
  }catch(error){show(error.message||"Report generation failed.",true);}
  finally{button.disabled=false;button.textContent="Generate selected report";updateReadiness();}
});

try{await load();}catch(error){$("request-summary").textContent=error.message;show(error.message,true);}
