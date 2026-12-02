import test from "node:test";
import assert from "node:assert/strict";
import { assessRothcInputReadiness, STATIC_INPUTS, MONTHLY_INPUTS } from "./model-input-manifest.js";

test("empty source manifest is blocked and exposes exact RothC data gaps",()=>{
  const result=assessRothcInputReadiness({
    assessmentYear:2026,
    baseline:{baseline_soc_stock_t_ha:42,result_status:"PROVISIONAL",valid_coverage_fraction:0.98},
    inputs:[]
  });
  assert.equal(result.ready,false);
  assert.equal(result.status,"BLOCKED");
  assert.equal(result.expectedStaticInputCount,6);
  assert.equal(result.expectedMonthlyInputCount,84);
  assert.equal(result.acceptedInputCount,0);
  assert.ok(result.blockers.some((value)=>value.includes("initial_pool_dpm_t_c_ha")));
  assert.ok(result.blockers.some((value)=>value.includes("open_pan_evaporation_mm:2026-01-01")));
});

test("complete, source-traceable static and monthly manifest passes structural readiness",()=>{
  const year=2026;
  const inputs=[];
  for(const variable of STATIC_INPUTS){
    inputs.push({
      variable_name:variable.name,period_start:null,period_end:null,
      value_numeric:variable.name==="clay_content_percent"?24:1,
      unit:variable.unit,source_name:"Validated fixture source",
      source_uri:"https://example.org/dataset/version-1",
      data_sha256:"a".repeat(64),quality_status:"AVAILABLE"
    });
  }
  for(let month=1;month<=12;month++){
    const start=year+"-"+String(month).padStart(2,"0")+"-01";
    const end=new Date(Date.UTC(year,month,0)).toISOString().slice(0,10);
    for(const variable of MONTHLY_INPUTS){
      inputs.push({
        variable_name:variable.name,period_start:start,period_end:end,
        value_numeric:variable.name==="plant_cover_binary"?1:
          variable.name==="dpm_rpm_ratio"?1.44:variable.name.endsWith("_mm")?50:25,
        unit:variable.unit,source_name:"Validated fixture source",
        source_uri:"https://example.org/dataset/version-1",
        data_sha256:"b".repeat(64),quality_status:"AVAILABLE"
      });
    }
  }
  const result=assessRothcInputReadiness({
    assessmentYear:year,
    baseline:{baseline_soc_stock_t_ha:42,result_status:"PROVISIONAL",valid_coverage_fraction:1},
    inputs
  });
  assert.equal(result.ready,true);
  assert.equal(result.blockers.length,0);
  assert.equal(result.acceptedInputCount,90);
});

test("missing baseline, wrong unit, duplicate month and unverified source fail closed",()=>{
  const result=assessRothcInputReadiness({assessmentYear:2026,baseline:null,inputs:[
    {variable_name:"rainfall_mm",period_start:"2026-01-01",period_end:"2026-01-31",
     value_numeric:10,unit:"inches",source_name:"Unverified",source_uri:"not-a-url",
     data_sha256:"not-a-hash",quality_status:"UNASSESSED"},
    {variable_name:"rainfall_mm",period_start:"2026-01-01",period_end:"2026-01-31",
     value_numeric:10,unit:"mm",source_name:"Unverified",source_uri:"not-a-url",
     data_sha256:"not-a-hash",quality_status:"UNASSESSED"}
  ]});
  assert.ok(result.blockers.includes("VALID_SOC_BASELINE_REQUIRED"));
  assert.ok(result.blockers.some((value)=>value.startsWith("DUPLICATE_INPUT_RECORD:rainfall_mm")));
  assert.ok(result.blockers.some((value)=>value.startsWith("MONTHLY_INPUT_MISSING_OR_UNVERIFIED:rainfall_mm")));
});
