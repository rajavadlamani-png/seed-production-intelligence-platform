import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, AUTHORIZED_USER_ID } from "../config.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const requestId = params.get("request_id");
let accessToken = null, refreshToken = null;
let request = null, field = null, boundary = null, baseline = null, model = null, sdeRuns = [];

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
  updateReadiness();
  $("run-baseline").disabled = !boundary.geometry_geojson;
  $("run-baseline").textContent = baseline ? "Re-run OpenLandMap baseline" : "Run OpenLandMap baseline";
  select.addEventListener("change",updateReadiness);
}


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

$("assess-model-inputs").addEventListener("click",async()=>{
  const button=$("assess-model-inputs");
  if(!baseline||baseline.result_status==="BLOCKED_LOW_COVERAGE"||
     Number(baseline.valid_coverage_fraction)<Number(request.minimum_valid_coverage||0.95)){
    show("A valid OpenLandMap baseline is required before assessing RothC inputs.",true);return;
  }
  button.disabled=true;button.textContent="Assessing monthly input provenance…";
  try{
    const {assessRothcInputReadiness}=await import("./soc-engine/model-input-manifest.js");
    const assessmentYear=new Date().getUTCFullYear()-1;
    const existingInputs=model?.id
      ? await rest("soc_model_inputs?model_run_id=eq."+encodeURIComponent(model.id)+"&select=*&limit=500")
      : [];
    const assessment=assessRothcInputReadiness({
      assessmentYear,
      baseline,
      inputs:existingInputs||[]
    });
    const executionBlocker="ROTHC_EXECUTION_NOT_IMPLEMENTED";
    const blockers=[...assessment.blockers,executionBlocker];
    const payload={
      request_id:request.id,
      baseline_result_id:baseline.id||null,
      model_name:"RothC",
      model_version:null,
      model_status:"NOT_VALIDATED",
      status:"BLOCKED",
      assessment_year:assessmentYear,
      depth_cm:30,
      baseline_soc_stock_t_ha:baseline.baseline_soc_stock_t_ha,
      input_provenance:{
        ...assessment,
        blockers,
        source_assessment:"No source values are fabricated or backfilled by this assessment.",
        model_execution:"Not invoked; a source-complete and locally validated model runner is still required."
      },
      limitations:[
        "This record is an input-readiness assessment, not a RothC simulation.",
        "The baseline total SOC stock does not determine the initial RothC carbon-pool partition.",
        "No annual SOC change, sequestration or CO2e result has been calculated."
      ],
      result_status:"VALIDATION_ONLY"
    };
    const saved=model?.id
      ? await rest("soc_model_runs?id=eq."+encodeURIComponent(model.id),{
          method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify(payload)
        })
      : await rest("soc_model_runs",{
          method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify([payload])
        });
    model=saved?.[0]||payload;
    await rest("soc_audit_requests?id=eq."+encodeURIComponent(request.id),{
      method:"PATCH",headers:{Prefer:"return=minimal"},
      body:JSON.stringify({status:"BLOCKED",failure_reason:"RothC model input readiness is blocked; see latest model-run provenance."})
    });
    request.status="BLOCKED";
    show("RothC readiness assessment saved. "+assessment.blockers.length+
      " input/source gate(s) remain unresolved, and model execution is not implemented. No SOC change was calculated.");
    updateReadiness();
  }catch(error){
    show(error.message||"RothC input readiness assessment failed.",true);
  }finally{
    button.disabled=false;button.textContent="Reassess RothC input readiness";
  }
});

$("fetch-climate-inputs").addEventListener("click",async()=>{
  const button=$("fetch-climate-inputs");
  if(!model?.id){show("First create a RothC readiness record using Assess RothC input readiness.",true);return;}
  if(!boundary?.geometry_geojson){show("The registered KML boundary geometry is unavailable.",true);return;}
  button.disabled=true;button.textContent="Fetching NASA POWER monthly data…";
  try{
    const {fetchNasaPowerMonthlyClimate}=await import("./soc-engine/nasa-power-monthly.js");
    const year=Number(model.assessment_year||new Date().getUTCFullYear()-1);
    const result=await fetchNasaPowerMonthlyClimate({geometry:boundary.geometry_geojson,year});
    const existing=await rest("soc_model_inputs?model_run_id=eq."+encodeURIComponent(model.id)+
      "&select=id,variable_name,period_start,period_end&limit=1000");
    const inserts=[];
    for(const record of result.records){
      const found=(existing||[]).find((row)=>row.variable_name===record.variable_name&&
        row.period_start===record.period_start&&row.period_end===record.period_end);
      const payload={model_run_id:model.id,...record};
      if(found){
        await rest("soc_model_inputs?id=eq."+encodeURIComponent(found.id),{
          method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify(payload)
        });
      }else inserts.push(payload);
    }
    if(inserts.length){
      await rest("soc_model_inputs",{
        method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify(inserts)
      });
    }
    const available=result.records.filter((row)=>row.quality_status==="AVAILABLE").length;
    const missing=result.records.filter((row)=>row.quality_status==="MISSING").length;
    show("NASA POWER source records saved for "+year+": "+available+
      " available, "+missing+" missing. Rainfall is converted from mm/day to calendar-month total. "+
      "The coordinate is a representative grid-cell point, not a field-average climate value. "+
      "Open-pan evaporation and management-derived carbon inputs remain unresolved.");
    updateReadiness();
  }catch(error){
    show(error.message||"NASA POWER monthly climate retrieval failed.",true);
  }finally{
    button.disabled=false;button.textContent="Refresh NASA POWER climate inputs";
  }
});

$("fetch-soil-inputs").addEventListener("click",async()=>{
  const button=$("fetch-soil-inputs");
  if(!model?.id){show("First create a RothC readiness record using Assess RothC input readiness.",true);return;}
  if(!boundary?.geometry_geojson){show("The registered KML boundary geometry is unavailable.",true);return;}
  button.disabled=true;button.textContent="Fetching SoilGrids clay rasters…";
  try{
    const {fetchSoilGridsClay0To30}=await import("./soc-engine/soilgrids-wcs.js");
    const result=await fetchSoilGridsClay0To30({
      geometry:boundary.geometry_geojson,
      minimumCoverage:Number(request.minimum_valid_coverage||0.95)
    });
    const existing=await rest("soc_model_inputs?model_run_id=eq."+encodeURIComponent(model.id)+
      "&variable_name=eq.clay_content_percent&select=id&limit=5");
    const payload={
      model_run_id:model.id,
      variable_name:"clay_content_percent",
      period_start:null,
      period_end:null,
      value_numeric:result.clayContentPercent,
      unit:"%",
      source_name:"ISRIC SoilGrids 2.0 WCS",
      source_uri:result.sourceUrl,
      source_version:result.sourceVersion,
      data_sha256:result.dataSha256,
      quality_status:result.status==="PROVISIONAL"?"AVAILABLE":"FLAGGED",
      metadata:{
        result_status:result.status,
        depth_cm:"0-30",
        depth_weighted_method:result.depthWeightedMethod,
        conversion:result.conversion,
        valid_coverage_fraction:result.validCoverageFraction,
        field_area_m2:result.fieldAreaM2,
        layers:result.layers,
        limitations:result.limitations,
        retrieved_at:result.retrievedAt
      }
    };
    if(existing?.[0]){
      await rest("soc_model_inputs?id=eq."+encodeURIComponent(existing[0].id),{
        method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify(payload)
      });
    }else{
      await rest("soc_model_inputs",{
        method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify([payload])
      });
    }
    show(result.status==="PROVISIONAL"
      ?"SoilGrids 0–30 cm clay estimate saved ("+result.clayContentPercent.toFixed(2)+
        "%). This is a 250 m modelled soil prediction, not a laboratory result. The three depth layers and coverage are retained."
      :"SoilGrids extraction completed below the required coverage. The clay input is flagged and cannot pass RothC readiness.");
    updateReadiness();
  }catch(error){
    show(error.message||"SoilGrids WCS clay extraction failed.",true);
  }finally{
    button.disabled=false;button.textContent="Refresh SoilGrids clay input";
  }
});

function selectedRun(){return sdeRuns.find((run)=>run.id===$("sde-run-select").value)||null;}
function updateReadiness(){
  const run=selectedRun();
  const socReady=!!baseline&&baseline.result_status!=="BLOCKED_LOW_COVERAGE"&&Number(baseline.valid_coverage_fraction)>=Number(request.minimum_valid_coverage||0.95)&&!!model&&model.status==="COMPLETED";
  const sdeReady=!!run&&String(run.status).toLowerCase()==="completed";
  const both=request?.audit_mode==="BOTH";
  const ready=socReady&&(!both||sdeReady);
  $("generate-report").disabled=!ready;
  $("assess-model-inputs").disabled=!baseline||baseline.result_status==="BLOCKED_LOW_COVERAGE"||Number(baseline.valid_coverage_fraction)<Number(request.minimum_valid_coverage||0.95);
  $("fetch-climate-inputs").disabled=!model?.id;
  $("fetch-soil-inputs").disabled=!model?.id;
  let text="SOC baseline: "+(baseline?"available":"pending")+". SOC model: "+(model?.status||"pending")+".";
  if(both)text+=" Single Drainage run: "+(run?run.status:"not selected")+".";
  if(ready)text+=" Required evidence is available for the selected report preference.";
  else text+=" Report generation remains disabled until the required audit results are complete.";
  $("report-readiness").textContent=text;
}

$("generate-report").addEventListener("click",async()=>{
  const run=selectedRun();
  if(!baseline||!model||model.status!=="COMPLETED"){show("SOC baseline and completed model output are required.",true);return;}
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
