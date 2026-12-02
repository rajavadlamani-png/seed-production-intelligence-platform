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
  select.addEventListener("change",updateReadiness);
}

function selectedRun(){return sdeRuns.find((run)=>run.id===$("sde-run-select").value)||null;}
function updateReadiness(){
  const run=selectedRun();
  const socReady=!!baseline&&baseline.result_status!=="BLOCKED_LOW_COVERAGE"&&Number(baseline.valid_coverage_fraction)>=Number(request.minimum_valid_coverage||0.95)&&!!model&&model.status==="COMPLETED";
  const sdeReady=!!run&&String(run.status).toLowerCase()==="completed";
  const both=request?.audit_mode==="BOTH";
  const ready=socReady&&(!both||sdeReady);
  $("generate-report").disabled=!ready;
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
