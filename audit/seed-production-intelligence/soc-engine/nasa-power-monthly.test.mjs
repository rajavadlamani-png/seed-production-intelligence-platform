import test from "node:test";
import assert from "node:assert/strict";
import {fetchNasaPowerMonthlyClimate,representativeFieldPoint} from "./nasa-power-monthly.js";

const square={type:"Polygon",coordinates:[[[78,17],[78.01,17],[78.01,17.01],[78,17.01],[78,17]]]};
const makeResponse=()=>{
  const rain={},temp={};
  for(let month=1;month<=12;month++){
    const key="2025"+String(month).padStart(2,"0");
    rain[key]=2;temp[key]=28;
  }
  return {
    ok:true,
    text:async()=>JSON.stringify({
      header:{api:{version:"v2.10.0"},sources:["MERRA2"]},
      parameters:{PRECTOTCORR:{units:"mm/day"},T2M:{units:"C"}},
      properties:{parameter:{PRECTOTCORR:rain,T2M:temp}}
    })
  };
};

test("representative point is derived from registered polygon geometry",()=>{
  const point=representativeFieldPoint(square);
  assert.ok(point.longitude>78&&point.longitude<78.01);
  assert.ok(point.latitude>17&&point.latitude<17.01);
  assert.equal(point.method,"PLANAR_LON_LAT_AREA_WEIGHTED_CENTROID");
  assert.match(point.spatialWarning,/not a field-polygon spatial average/);
});

test("NASA POWER monthly data become 24 traceable monthly records with correct rainfall conversion",async()=>{
  let requestedUrl;
  const result=await fetchNasaPowerMonthlyClimate({
    geometry:square,year:2025,
    fetchImpl:async(url)=>{requestedUrl=url;return makeResponse();}
  });
  assert.equal(result.records.length,24);
  assert.equal(result.complete,true);
  assert.match(requestedUrl,/parameters=PRECTOTCORR%2CT2M/);
  const january=result.records.find((row)=>row.variable_name==="rainfall_mm"&&row.period_start==="2025-01-01");
  assert.equal(january.value_numeric,62);
  assert.equal(january.unit,"mm");
  assert.equal(january.metadata.raw_value,2);
  assert.equal(january.metadata.transformation.includes("calendar days"),true);
  const temperature=result.records.find((row)=>row.variable_name==="mean_air_temperature_c"&&row.period_start==="2025-01-01");
  assert.equal(temperature.value_numeric,28);
  assert.equal(temperature.unit,"°C");
  assert.match(january.data_sha256,/^[0-9a-f]{64}$/);
  assert.equal(january.data_sha256,temperature.data_sha256);
  assert.equal(january.quality_status,"AVAILABLE");
});

test("NASA fill values remain missing and do not become fabricated zeros",async()=>{
  const response=makeResponse();
  const original=JSON.parse(await response.text());
  original.properties.parameter.PRECTOTCORR["202501"]=-999;
  original.properties.parameter.T2M["202501"]=null;
  const result=await fetchNasaPowerMonthlyClimate({
    geometry:square,year:2025,
    fetchImpl:async()=>({ok:true,text:async()=>JSON.stringify(original)})
  });
  assert.equal(result.records.length,24);
  assert.equal(result.records.filter((row)=>row.quality_status==="MISSING").length,2);
  assert.equal(result.records.find((row)=>row.variable_name==="rainfall_mm"&&row.period_start==="2025-01-01").value_numeric,null);
  assert.deepEqual(result.missingMonths,["2025-01-01"]);
  assert.equal(result.complete,false);
});

test("rejects unverified geometry, incomplete years, HTTP errors and unit drift",async()=>{
  await assert.rejects(()=>fetchNasaPowerMonthlyClimate({geometry:null,year:2025}));
  await assert.rejects(()=>fetchNasaPowerMonthlyClimate({geometry:square,year:2026}));
  await assert.rejects(()=>fetchNasaPowerMonthlyClimate({geometry:square,year:2025,fetchImpl:async()=>({ok:false,status:503})}));
  const response=makeResponse();
  const payload=JSON.parse(await response.text());
  payload.parameters.PRECTOTCORR.units="mm";
  await assert.rejects(()=>fetchNasaPowerMonthlyClimate({
    geometry:square,year:2025,fetchImpl:async()=>({ok:true,text:async()=>JSON.stringify(payload)})
  }),/units did not match/);
});
