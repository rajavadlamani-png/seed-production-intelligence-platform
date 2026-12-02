export const ROTHC_INPUT_CONTRACT_VERSION = "rothc-input-contract-0.1.0";

export const STATIC_INPUTS = Object.freeze([
  { name:"clay_content_percent", unit:"%", description:"Clay content at the modelled 0–30 cm depth." },
  { name:"initial_pool_dpm_t_c_ha", unit:"t C/ha", description:"Initial decomposable plant material pool." },
  { name:"initial_pool_rpm_t_c_ha", unit:"t C/ha", description:"Initial resistant plant material pool." },
  { name:"initial_pool_bio_t_c_ha", unit:"t C/ha", description:"Initial microbial biomass pool." },
  { name:"initial_pool_hum_t_c_ha", unit:"t C/ha", description:"Initial humified organic matter pool." },
  { name:"initial_pool_iom_t_c_ha", unit:"t C/ha", description:"Initial inert organic matter pool." }
]);

export const MONTHLY_INPUTS = Object.freeze([
  { name:"rainfall_mm", unit:"mm", description:"Total rainfall for the calendar month." },
  { name:"open_pan_evaporation_mm", unit:"mm", description:"Monthly open-pan evaporation; an alternative PET method needs explicit model-method approval." },
  { name:"mean_air_temperature_c", unit:"°C", description:"Monthly mean air temperature." },
  { name:"plant_carbon_input_t_c_ha", unit:"t C/ha", description:"Monthly plant, root and rhizodeposition carbon input." },
  { name:"fym_carbon_input_t_c_ha", unit:"t C/ha", description:"Monthly farmyard-manure / organic-amendment carbon input." },
  { name:"plant_cover_binary", unit:"0/1", description:"RothC plant cover state: 0 bare, 1 covered." },
  { name:"dpm_rpm_ratio", unit:"ratio", description:"Decomposability ratio for plant carbon inputs." }
]);

export const CANDIDATE_SOURCES = Object.freeze([
  {
    id:"nasa-power-monthly",
    name:"NASA POWER Monthly API",
    supports:["rainfall_mm","mean_air_temperature_c"],
    status:"IMPLEMENTED_POINT_PROXY_NOT_FIELD_AVERAGE",
    limitation:"The browser adapter retrieves monthly PRECTOTCORR and T2M at one representative coordinate. It is not a field-polygon average; local QA and RothC suitability remain unvalidated."
  },
  {
    id:"copernicus-vegetation",
    name:"Copernicus vegetation observations",
    supports:["vegetation_observation_only"],
    status:"SUPPORTING_EVIDENCE_ONLY",
    limitation:"Vegetation indices are not treated as a validated binary RothC plant-cover series or as measured carbon inputs."
  },
  {
    id:"soilgrids-wcs",
    name:"ISRIC SoilGrids 2.0 WCS",
    supports:["clay_content_percent"],
    status:"IMPLEMENTED_NOT_LIVE_VERIFIED",
    limitation:"The browser adapter retrieves three 250 m depth layers and area-weights the KML polygon, but live WCS CORS, GeoTIFF CRS/NoData metadata and returned coverage identifiers still require validation. The source is a modelled soil prediction, not a laboratory measurement."
  }
]);

const validHash = (value) => typeof value === "string" && /^[0-9a-f]{64}$/i.test(value);
const validDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));
const monthStart = (year, month) => year + "-" + String(month).padStart(2,"0") + "-01";
const monthEnd = (year, month) => new Date(Date.UTC(year,month,0)).toISOString().slice(0,10);

function recordIsUsable(record, variable, periodStart, periodEnd) {
  return record &&
    record.variable_name === variable.name &&
    record.period_start === periodStart &&
    record.period_end === periodEnd &&
    record.value_numeric !== null && record.value_numeric !== undefined && record.value_numeric !== "" &&
    Number.isFinite(Number(record.value_numeric)) &&
    record.unit === variable.unit &&
    record.quality_status === "AVAILABLE" &&
    typeof record.source_name === "string" && record.source_name.trim() &&
    typeof record.source_uri === "string" && /^https?:\/\//i.test(record.source_uri) &&
    validHash(record.data_sha256);
}

export function assessRothcInputReadiness({ assessmentYear, baseline, inputs = [] } = {}) {
  const blockers = [];
  const warnings = [];
  if (!Number.isInteger(assessmentYear) || assessmentYear < 1900 || assessmentYear > 2200) {
    blockers.push("ASSESSMENT_YEAR_INVALID");
  }
  if (!baseline || !Number.isFinite(Number(baseline.baseline_soc_stock_t_ha)) ||
      baseline.result_status === "BLOCKED_LOW_COVERAGE" ||
      Number(baseline.valid_coverage_fraction) < 0.95) {
    blockers.push("VALID_SOC_BASELINE_REQUIRED");
  }

  const usable = [];
  for (const variable of STATIC_INPUTS) {
    const matches = inputs.filter((item) => item.variable_name === variable.name);
    if (matches.length !== 1 || !recordIsUsable(matches[0],variable,null,null)) {
      blockers.push("STATIC_INPUT_MISSING_OR_UNVERIFIED:" + variable.name);
    } else {
      const value = Number(matches[0].value_numeric);
      if ((variable.name === "clay_content_percent" && (value < 0 || value > 100)) ||
          (variable.name !== "clay_content_percent" && value < 0)) {
        blockers.push("STATIC_INPUT_VALUE_OUT_OF_RANGE:" + variable.name);
      } else {
        usable.push(matches[0]);
      }
    }
  }

  for (let month = 1; month <= 12; month++) {
    const start = monthStart(assessmentYear,month);
    const end = monthEnd(assessmentYear,month);
    for (const variable of MONTHLY_INPUTS) {
      const matches = inputs.filter((item) =>
        item.variable_name === variable.name &&
        item.period_start === start &&
        item.period_end === end
      );
      if (matches.length !== 1 || !recordIsUsable(matches[0],variable,start,end)) {
        blockers.push("MONTHLY_INPUT_MISSING_OR_UNVERIFIED:" + variable.name + ":" + start);
      } else {
        const value = Number(matches[0].value_numeric);
        if ((variable.name === "plant_cover_binary" && ![0,1].includes(value)) ||
            (variable.name === "dpm_rpm_ratio" && value <= 0) ||
            (variable.name.endsWith("_mm") && value < 0) ||
            (variable.name.endsWith("_t_c_ha") && value < 0) ||
            (variable.name === "clay_content_percent" && (value < 0 || value > 100))) {
          blockers.push("INPUT_VALUE_OUT_OF_RANGE:" + variable.name + ":" + start);
        } else {
          usable.push(matches[0]);
        }
      }
    }
  }

  const duplicateKeys = new Set();
  for (const input of inputs) {
    const key = [input.variable_name,input.period_start || "",input.period_end || ""].join("|");
    if (duplicateKeys.has(key)) blockers.push("DUPLICATE_INPUT_RECORD:" + key);
    duplicateKeys.add(key);
  }

  warnings.push("A valid 0–30 cm total SOC baseline does not determine the initial RothC DPM, RPM, BIO, HUM and IOM pool partition.");
  warnings.push("Remote-sensing vegetation indices are not accepted as verified residue inputs, manure inputs, DPM/RPM ratios or binary plant-cover observations without an approved local method.");
  warnings.push("NASA POWER rainfall and temperature are available as representative grid-cell point proxies only; they are not field-polygon averages and need local QA before model use.");
  warnings.push("No RothC simulation is run by this readiness assessment.");

  return {
    contractVersion:ROTHC_INPUT_CONTRACT_VERSION,
    assessmentYear,
    ready:blockers.length===0,
    status:blockers.length===0?"READY_FOR_MODEL_REVIEW":"BLOCKED",
    expectedStaticInputCount:STATIC_INPUTS.length,
    expectedMonthlyInputCount:MONTHLY_INPUTS.length*12,
    acceptedInputCount:usable.length,
    blockers,
    warnings,
    candidateSources:CANDIDATE_SOURCES,
    assessedAt:new Date().toISOString()
  };
}
