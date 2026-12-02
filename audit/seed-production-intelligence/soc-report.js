(() => {
  const GREEN = "#1F5135", GOLD = "#B39A62", INK = "#202A23", MUTED = "#69766D", IVORY = "#FBFAF5";
  const esc = (value) => String(value ?? "—").replace(/[&<>"]/g, (char) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[char]));
  const fmt = (value, digits = 3) => value === null || value === undefined || value === "" || !Number.isFinite(Number(value)) ? "Not available" : Number(value).toFixed(digits);
  const short = (value) => String(value || "Not recorded").slice(0, 90);
  const table = (headers, rows, fontSize = 8) => ({
    table: {
      headerRows: 1, widths: headers.map(() => "*"),
      body: [
        headers.map((value) => ({text:String(value),bold:true,color:"#FFFFFF",fillColor:GREEN,fontSize,margin:[4,4,4,4]})),
        ...(rows?.length ? rows : [[ "No records available.", ...Array(Math.max(0, headers.length - 1)).fill("") ]])
          .map((row) => headers.map((_, index) => ({text:String(row[index] ?? "—"),fontSize:fontSize-0.2,color:INK,margin:[4,3,4,3],noWrap:false}))),
      ],
    },
    layout: {hLineColor:()=>"#CBD5CE",vLineColor:()=>"#D7DFD9",paddingLeft:()=>4,paddingRight:()=>4,paddingTop:()=>3,paddingBottom:()=>3},
    margin:[0,4,0,9],
  });

  function socSections({request,field,boundary,baseline,model}) {
    if (!baseline) throw new Error("SOC baseline result is not available.");

    if (baseline.result_status === "BLOCKED_LOW_COVERAGE" || Number(baseline.valid_coverage_fraction) < Number(request.minimum_valid_coverage || 0.95)) {
      throw new Error("SOC baseline is blocked because valid raster coverage is below the required threshold.");
    }
    const generatedAt = new Date().toISOString();
    const reportRef = "SH-SOC-" + generatedAt.slice(0,10).replaceAll("-","") + "-" + String(request.id).slice(0,8).toUpperCase();
    const content = [];
    const section = (title) => content.push({text:title,style:"section",keepWithNext:true});
    const para = (value, style = "body") => content.push({text:String(value ?? ""),style,margin:[0,1,0,5]});
    content.push({columns:[
      {width:"*",stack:[
        {text:"SAGE HARVEST · ANVORA",fontSize:9,bold:true,color:GREEN,characterSpacing:1.2},
        {text:"SOIL ORGANIC CARBON AUDIT REPORT",fontSize:18,bold:true,color:GREEN,margin:[0,5,0,3]},
        {text:"0–30 cm SOC baseline and indicative change evidence",fontSize:9,color:INK}
      ]},
      {width:190,stack:[
        {text:"REPORT REFERENCE",fontSize:7,bold:true,color:MUTED,alignment:"right"},
        {text:reportRef,fontSize:9,bold:true,color:GREEN,alignment:"right",margin:[0,3,0,0]}
      ]}
    ],columnGap:12,margin:[0,0,0,8]});
    content.push({canvas:[{type:"line",x1:0,y1:0,x2:785,y2:0,lineWidth:2,lineColor:GOLD}],margin:[0,0,0,10]});
    content.push({text:"SOC AUDIT · "+esc(field.field_code),style:"title"});
    para("Generated: "+generatedAt+" UTC");
    para("Audit request ID: "+request.id);
    section("1. Field and boundary provenance");
    content.push(table(["Parameter","Recorded value"],[
      ["Project ID",request.project_id || "No project linked"],
      ["Field reference",field.field_code],
      ["Crop field",field.crop || "Not recorded"],
      ["Boundary version",boundary.version_no],
      ["Original KML",boundary.original_filename],
      ["KML SHA-256",boundary.source_sha256],
      ["Boundary area (PostGIS)",boundary.area_m2 ? fmt(Number(boundary.area_m2)/10000,4)+" ha" : "Not recorded"],
      ["Location verification",field.location_verified_status || "UNABLE_TO_VERIFY"],
      ["Assessment depth","0–30 cm"],
      ["Assessment cadence","Annual"]
    ],7.2));
    section("2. OpenLandMap-soildb baseline");
    content.push(table(["Parameter","Result"],[
      ["Collection",baseline.dataset_collection_id],
      ["STAC item",baseline.dataset_item_id],
      ["Data period",String(baseline.dataset_period_start || "Not supplied")+" to "+String(baseline.dataset_period_end || "Not supplied")],
      ["Mean SOC density asset",baseline.mean_asset_key],
      ["Mean asset resolution",String(baseline.mean_asset_resolution_m)+" m"],
      ["Mean SOC density",fmt(baseline.mean_soc_density_kg_m3)+" kg C/m³"],
      ["Baseline SOC stock density",fmt(baseline.baseline_soc_stock_t_ha)+" t C/ha (0–30 cm)"],
      ["Observed stock over valid raster area",fmt(baseline.baseline_soc_stock_covered_area_t_c)+" t C"],
      ["Whole-field total SOC stock (only at 100% valid coverage)",fmt(baseline.baseline_soc_stock_total_t_c)+" t C"],
      ["Whole-field total available",baseline.whole_field_total_available === true ? "Yes — complete valid coverage" : "No — no-data area not extrapolated"],
      ["Valid raster coverage",fmt(Number(baseline.valid_coverage_fraction)*100,2)+"%"],
      ["Valid pixels",baseline.valid_pixel_count],
      ["Coverage threshold",fmt(Number(request.minimum_valid_coverage || 0.95)*100,0)+"% minimum"],
      ["Area-weighting method",baseline.area_weighting_method]
    ],7.2));
    section("3. Provider uncertainty and data quality");
    content.push(table(["Parameter","Recorded value"],[
      ["P16 asset",baseline.uncertainty_p16_asset_key || "Not available"],
      ["P84 asset",baseline.uncertainty_p84_asset_key || "Not available"],
      ["Uncertainty layer resolution",baseline.uncertainty_asset_resolution_m ? baseline.uncertainty_asset_resolution_m+" m" : "Not supplied"],
      ["Interpretation",baseline.uncertainty_interpretation || "Not supplied"],
      ["Result status",baseline.result_status],
      ["Quality flags",JSON.stringify(baseline.quality_flags || [])]
    ],7));
    para("The provider p16/p84 layers are 120 m contextual uncertainty assets. They are not represented as 30 m per-pixel uncertainty or as a field-level confidence interval.","warning");
    section("4. Indicative change evidence");
    if (model?.input_provenance?.ndvi_trend) {
      const trend = model.input_provenance.ndvi_trend;
      content.push(table(["Parameter","Satellite vegetation trend"],[
        ["Source",trend.source_name || "Copernicus Global Land Service NDVI"],
        ["Product version",trend.product_version || "Not recorded"],
        ["Observation period",String(trend.first_year || "—")+" to "+String(trend.last_year || "—")],
        ["Annual NDVI slope",fmt(trend.annual_slope_ndvi_per_year,5)+" NDVI/year"],
        ["First-to-last NDVI difference",fmt(trend.first_to_last_change_ndvi,4)],
        ["Interpretation",trend.interpretation || "Not classified"],
        ["Valid annual summaries",(trend.annual_summaries || []).length]
      ],7));
    } else {
      para("Satellite vegetation-history processing has not yet been completed for this field. No SOC-change value is reported. The change indicator will be added after the Copernicus NDVI source adapter is connected and its spatial coverage and data quality are verified.","warning");
    }
    para("NDVI describes vegetation greenness; it is not a direct measurement of soil organic carbon. No NDVI-to-SOC conversion, t C/ha change or CO₂e estimate is made in this prototype.","warning");
    section("5. Change-evidence provenance");
    content.push(table(["Parameter","Recorded provenance"],Object.entries(model?.input_provenance?.ndvi_trend || {}).map(([key,value])=>[key,typeof value==="string"?value:JSON.stringify(value)]),6.8));
    section("6. Processing provenance");
    content.push(table(["Parameter","Value"],[
      ["SOC request ID",request.id],
      ["Baseline result ID",baseline.id],
      ["Change evidence record ID",model?.id || "Not recorded"],
      ["Boundary SHA-256",boundary.source_sha256],
      ["Baseline data SHA-256",baseline.data_sha256 || "Not recorded"],
      ["Baseline processing config SHA-256",baseline.processing_config_sha256 || "Not recorded"],
      ["Change evidence config SHA-256",model?.model_config_sha256 || "Not recorded"],
      ["Baseline processed at",baseline.processed_at || "Not recorded"],
      ["Change evidence completed at",model?.completed_at || "Not recorded"],
      ["Report generated at",generatedAt]
    ],6.8));
    section("7. Limitations and auditor notes");
    const limitations = [
      "The baseline is derived from a global modelled soil-property dataset and is not a field soil-laboratory measurement.",
      "The KML defines the field boundary; it does not itself measure soil organic carbon or establish a change in soil-carbon stock.",
      "The 30 m mean and 120 m p16/p84 contextual layers have different spatial resolutions and must not be conflated.",
      "A valid-data coverage threshold is applied. No-data pixels are not extrapolated.",
      "Satellite vegetation trends are contextual evidence and are not converted to SOC stock change.",
      "Management practices are not inferred as verified facts from satellite observations.",
      "No methodology compliance, permanence, reversal treatment, verified removal or carbon-credit eligibility is established by this report."
    ];
    [...limitations,...(Array.isArray(baseline.limitations)?baseline.limitations:[]),...(Array.isArray(model?.limitations)?model.limitations:[])].forEach((value)=>para("• "+value));
    section("8. Independent review");
    content.push(table(["Review item","Auditor entry"],[
      ["Reviewer / organisation","____________________________________________"],
      ["Review date","____________________________________________"],
      ["Sampling or laboratory evidence reviewed","☐ Yes  ☐ No  ☐ Not applicable"],
      ["Model inputs and assumptions reviewed","☐ Yes  ☐ No"],
      ["Material limitations recorded","____________________________________________"],
      ["Auditor conclusion","____________________________________________"]
    ],7));
    para("End of SOC evidence report.","brand");
    return {reportRef,content};
  }

  function documentDefinition(title, reference, content) {
    return {
      pageSize:"A4",pageOrientation:"landscape",pageMargins:[30,36,30,42],
      info:{title,author:"Sage Harvest Agro",subject:reference},
      defaultStyle:{font:"Roboto",fontSize:8,color:INK,lineHeight:1.12},
      styles:{
        brand:{fontSize:8.8,bold:true,color:GREEN,margin:[0,1,0,4]},
        title:{fontSize:15,bold:true,color:GREEN,margin:[0,4,0,5]},
        section:{fontSize:11,bold:true,color:GREEN,margin:[0,10,0,5]},
        body:{fontSize:8,color:INK,margin:[0,1,0,5]},
        warning:{fontSize:8.2,color:"#704B12",fillColor:"#FFF7E9",margin:[0,4,0,8]},
      },
      background:(page,pageSize)=>({canvas:[{type:"rect",x:0,y:0,w:pageSize.width,h:pageSize.height,color:IVORY}]}),
      content,
      footer:(page,pages)=>({columns:[
        {text:"SAGE HARVEST · "+reference,margin:[30,5,0,0],fontSize:7,bold:true,color:GREEN},
        {text:"Confidential audit evidence report",alignment:"center",margin:[0,5,0,0],fontSize:7,color:MUTED},
        {text:"Page "+page+" of "+pages,alignment:"right",margin:[0,5,30,0],fontSize:7,color:MUTED}
      ],margin:[0,7,0,0]})
    };
  }

  async function download(definition, filename) {
    if (!window.pdfMake) throw new Error("PDF report library did not load.");
    await new Promise((resolve,reject)=>{
      try {
        window.pdfMake.createPdf(definition).getBlob((blob)=>{
          if(!blob){reject(new Error("PDF renderer returned an empty file."));return;}
          const url=URL.createObjectURL(blob);
          const anchor=document.createElement("a");
          anchor.href=url;anchor.download=filename;
          document.body.append(anchor);anchor.click();anchor.remove();
          window.setTimeout(()=>URL.revokeObjectURL(url),30000);
          resolve();
        });
      } catch (error) { reject(error); }
    });
  }

  window.socPdfGenerate = async (payload) => {
    const result = socSections(payload);
    const def = documentDefinition("Sage Harvest SOC Audit Evidence Report",result.reportRef,result.content);
    await download(def,"SageHarvest_SOC_"+String(payload.field.field_code).replace(/[^A-Za-z0-9_-]/g,"_")+"_"+String(payload.request.id).slice(0,8)+".pdf");
  };

  window.combinedAuditPdfGenerate = async ({request,field,boundary,baseline,model,sdeRun,sdeObservations}) => {
    if (!sdeRun || String(sdeRun.status).toLowerCase() !== "completed") throw new Error("A completed Single Drainage audit run is required for a combined report.");
    const soc = socSections({request,field,boundary,baseline,model});
    const generatedAt = new Date().toISOString();
    const reportRef = "SH-COMBINED-" + generatedAt.slice(0,10).replaceAll("-","") + "-" + String(request.id).slice(0,8).toUpperCase();
    const content = [
      {text:"SAGE HARVEST · ANVORA",fontSize:9,bold:true,color:GREEN,characterSpacing:1.2},
      {text:"COMBINED FIELD AUDIT EVIDENCE REPORT",fontSize:18,bold:true,color:GREEN,margin:[0,5,0,3]},
      {text:"Single Drainage Audit + Soil Organic Carbon Audit",fontSize:10,color:INK},
      {text:"Report reference: "+reportRef+" · Generated: "+generatedAt+" UTC",fontSize:8,color:MUTED,margin:[0,5,0,10]},
      {canvas:[{type:"line",x1:0,y1:0,x2:785,y2:0,lineWidth:2,lineColor:GOLD}],margin:[0,0,0,10]},
      {text:"1. Common project and field boundary",style:"section"},
      table(["Parameter","Value"],[
        ["Project ID",request.project_id || "No project linked"],
        ["Field reference",field.field_code],
        ["Boundary version",boundary.version_no],
        ["Original KML",boundary.original_filename],
        ["Boundary SHA-256",boundary.source_sha256],
        ["Boundary area (PostGIS)",boundary.area_m2 ? fmt(Number(boundary.area_m2)/10000,4)+" ha" : "Not recorded"]
      ],7.2),
      {text:"2. Single Drainage Audit evidence",style:"section"},
      table(["Parameter","Recorded result"],[
        ["Audit run ID",sdeRun.id],
        ["Run status",sdeRun.status],
        ["Monitoring period",String(sdeRun.monitoring_start || "—")+" to "+String(sdeRun.monitoring_end || "—")],
        ["Finding grade",sdeRun.finding || "Not recorded"],
        ["Sentinel-1 acquisitions",(sdeObservations||[]).filter((o)=>o.sensor==="S1").length],
        ["Sentinel-2 composites",(sdeObservations||[]).filter((o)=>o.sensor==="S2").length],
        ["Run summary",JSON.stringify(sdeRun.summary || {})]
      ],7),
      {text:"Single Drainage observation register (saved source records)",fontSize:9,bold:true,color:GREEN,margin:[0,4,0,4]},
      table(["Sensor","Date / interval","Product","VV dB","VH dB","NDVI mean","NDMI mean","Quality"],
        (sdeObservations||[]).slice(0,100).map((o)=>[
          o.sensor,
          o.acquired_at || ((o.aggregation_start||"")+" – "+(o.aggregation_end||"")),
          o.product_name || o.acquisition_key || "—",
          fmt(o.vv_median_db,2),fmt(o.vh_median_db,2),
          fmt(o.indices?.ndvi?.mean,3),fmt(o.indices?.ndmi?.mean,3),
          (Array.isArray(o.quality_flags)?o.quality_flags:[]).join(", ") || "—"
        ]),5.8),
      ...(sdeObservations?.length > 100 ? [{text:"Showing the first 100 of "+sdeObservations.length+" saved SDE observations in this combined report. The full observation register remains available in the audit workbench.",fontSize:7,color:MUTED,italics:true,margin:[0,0,0,8]}] : []),
      {text:"3. Soil Organic Carbon Audit evidence",style:"section"},
      ...soc.content,
      {text:"4. Combined-report interpretation boundary",style:"section"},
      {text:"The Single Drainage and SOC sections are separate evidence streams with different datasets, analytical methods and limitations. A result in one module does not validate or substitute for a result in the other. The combined PDF contains a consolidated Single Drainage summary and saved observation register alongside the SOC report section; it does not reproduce every chart and appendix of the standalone Single Drainage PDF. Select separate reports when the complete standalone report layouts are required. The combined document is not a certification, verification opinion or carbon-credit issuance decision.",style:"warning"}
    ];
    const def = documentDefinition("Sage Harvest Combined Field Audit Evidence Report",reportRef,content);
    await download(def,"SageHarvest_Combined_"+String(field.field_code).replace(/[^A-Za-z0-9_-]/g,"_")+"_"+String(request.id).slice(0,8)+".pdf");
  };
})();
