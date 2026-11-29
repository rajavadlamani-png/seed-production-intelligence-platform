/* PDF companion for the Sentinel-1 dMRV field audit report.
   Loaded after s1-backscatter.js; reuses its observation, chart and map functions.
   The existing UI chart and basemap renderers are intentionally untouched. */
async function s1PdfObservationHash(field) {
  if (!window.crypto?.subtle || typeof TextEncoder === "undefined") return "Not available in this browser context";
  const rows=(field.rawRows||[]).map(r=>({
    acquisition_id:r.acquisition_id,acquired_at:r.acquired_at,relative_orbit:r.relative_orbit,
    orbit_direction:r.orbit_direction,vv_db:r.vv_db,vh_db:r.vh_db,vv_minus_vh_db:r.vv_minus_vh_db,
    pixel_count:r.pixel_count,buffer_m:r.buffer_m,center_lat:r.center_lat,center_lon:r.center_lon,
    center_method:r.center_method,processing_version:r.processing_version,boundary_version_id:r.source_metadata?.boundary_version_id,source_reference:r.source_metadata?.source_reference,geometry_type:r.source_metadata?.geometry_type,geometry_srid:r.source_metadata?.geometry_srid,geometry_area_m2:r.source_metadata?.geometry_area_m2,geometry_vertex_count:r.source_metadata?.geometry_vertex_count,boundary_geojson:r.source_metadata?.boundary_geojson,statistics_time_range:r.source_metadata?.statistics_time_range,geometry_pixel_count:r.source_metadata?.geometry_pixel_count,valid_coverage_pct:r.source_metadata?.valid_coverage_pct,product_names:r.source_metadata?.product_names||[]
  })).sort((a,b)=>String(a.acquired_at).localeCompare(String(b.acquired_at))||String(a.acquisition_id).localeCompare(String(b.acquisition_id)));
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(rows)));
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
}
function s1PdfImageData(value) {
  if(!value)return null;
  const bytes=value instanceof Uint8Array?value:new Uint8Array(value);
  let binary="";
  for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,Math.min(i+0x8000,bytes.length)));
  return "data:image/png;base64,"+btoa(binary);
}
function s1PdfTable(headers,rows,size=7.2) {
  const body=[headers.map(v=>({text:String(v??""),bold:true,color:"#fff",fillColor:"#1F5135",fontSize:size,margin:[3,4,3,4]}))];
  (rows||[]).forEach(row=>body.push(row.map(v=>({text:String(v??"—"),fontSize:size,margin:[3,3,3,3],color:"#202939"}))));
  return {table:{headerRows:1,dontBreakRows:true,keepWithHeaderRows:1,widths:headers.map(()=>"*"),body},layout:"lightHorizontalLines",margin:[0,4,0,8]};
}
async function s1PdfBuildReport(field,record,context) {
  if(!window.pdfMake)throw new Error("PDF library did not load. Refresh and try again.");
  const ref=s1AuditorReportReference(field,context.generatedAt),body=[];
  const h=t=>body.push({text:t,style:"section",keepWithNext:true});
  const p=(t,style)=>body.push({text:String(t??""),style:style||"body",margin:[0,1,0,5]});
  const t=(heads,rows,size)=>body.push(s1PdfTable(heads,rows,size));
  let logo=null;try{logo=s1PdfImageData(await s1AuditorLoadLogoPng());}catch(e){console.warn("Report logo unavailable",e);}
  if(logo)body.push({image:logo,width:150,alignment:"center",margin:[0,0,0,5]});
  else body.push({text:"SAGE HARVEST AGRO",style:"brand",alignment:"center"});
  body.push({text:"SEED PRODUCTION INTELLIGENCE",style:"brand",alignment:"center"});
  body.push({text:"dMRV – Multi-sensor Satellite Evidence for Drainage Event Screening",style:"subtitle",alignment:"center",margin:[0,0,0,10]});
  body.push({text:"FIELD AUDIT EVIDENCE REPORT · "+field.fieldNo,style:"title"});
  p("dMRV CONCEPT & FRAMEWORK ORIGINATOR: RAJA VADLAMANI","brand");
  p("Intellectual property attribution: Original dMRV concept, framework, analytical methodology and report architecture attributed to Raja Vadlamani. See the Intellectual Property and Attribution Notice at the end of this report.");
  p("Report reference: "+ref,"brand");
  p("Generated: "+s1AuditorDate(context.generatedAt));
  p("Observation-data SHA-256: "+context.observationHash);
  const events=s1BackscatterSingleDrainageEvents(field.observations||[]);
  const confidence=events.some(e=>String(e.signalBasis||"").includes("Open-water"))?"Moderate screening signal":events.length?"Low screening signal":"No candidate event flagged";
  const flags=[];
  if(!(field.observations||[]).length)flags.push("No acquisition observations returned in this session");
  if(!field.boundaryGeoJSON)flags.push("No imported KML polygon returned by the extraction endpoint");
  if((field.observations||[]).some((r,i,a)=>i>0&&(Date.parse(r.date+"T00:00:00Z")-Date.parse(a[i-1].date+"T00:00:00Z"))/86400000>18))flags.push("Acquisition gap exceeds 18 days");
  h("1. Executive summary and field identification");
  p("Finding: "+(events.length?events.length+" candidate single drainage transition(s) identified":"No candidate single drainage transition identified"),"finding");
  p("Screening confidence: "+confidence);
  p("Boundary linkage: the Beta field record is matched to one imported KML boundary in the same company workspace using strict spatial tolerances (maximum boundary deviation 0.01 m; symmetric-difference area 0.01 m²). Administrative location labels are not independently verified.");
  p("Data-quality flags: "+(flags.length?flags.join("; "):"No Release 1 screening flags identified; this is not a certification of evidence quality."));
  p("Candidate transition timing is reported as the interval between the preceding wet/saturated or open-water-like acquisition and the following acquisition outside both water-related reference bands. This interval bounds when the radar transition was detected; it does not establish the actual date or occurrence of field drainage, which requires field validation.");
  const c=field.center||{};
  t(["Field","Value"],[
    ["Beta field record reference",field.fieldNo],["Registered KML field code",field.boundary?.fieldCode||"Not available"],["KML source file",field.boundary?.sourceReference||"Not available"],["Crop (Beta record)",record?.crop||"Not available"],
    ["KML point-on-surface",String(c.latitude??"Not available")+", "+String(c.longitude??"Not available")],
    ["Reference-point method",c.method||"Not available"],["Extraction footprint","Complete imported KML polygon"],
    ["Extraction period",context.from+" to "+context.to],["Relative orbit",context.relativeOrbit||"All saved orbits"],
    ["Pass direction",context.orbitDirection==="AUTO"?"All saved directions":context.orbitDirection]
  ]);
  h("2. Geospatial field identification and observation footprint");
  const map=await s1AuditorBuildGeospatialMap(record,field);
  if(map.image)body.push({image:s1PdfImageData(map.image),fit:[760,430],alignment:"center",margin:[0,3,0,5]});
  else p("No geospatial map could be rendered because no usable field or observation coordinates were available.");
  p("Map overlay: existing Esri World Imagery basemap retained. The complete imported KML polygon is shaded in gold, including all polygon parts and interior rings. The red point marks the polygon point-on-surface for map reference only; no circular extraction buffer is used.");
  t(["Geospatial evidence","Recorded value"],map.summary||[]);
  p("Geometry and area notes refer to the imported KML Polygon or MultiPolygon stored with the observation provenance, not a cadastral survey. The reference point is not used to define the extraction footprint.");
  h("3. Satellite observation graphs");
  const svg=s1AuditorBuildChartSvg(field);
  if(svg){const png=await s1AuditorSvgToPng(svg);body.push({image:s1PdfImageData(png),fit:[760,430],alignment:"center",margin:[0,2,0,4]});}
  else p("No graph can be plotted because no valid acquisition observations were returned.");
  p("VV, VH and VV−VH are plotted at actual acquisition dates. Gaps are not interpolated. Red shading marks the candidate detection interval between the two actual acquisitions; it is not a fixed-duration window or a confirmed drainage date.");
  h("3A. Sentinel-2 complementary optical evidence");
  const s2=context.sentinel2;
  if(s2?.observations?.length){
    p("Sentinel-2 optical statistics retrieved using the same Seed Intelligence EO Worker request contract as Field Application View. The full imported KML Polygon/MultiPolygon is supplied together with its bounding box; provider statistics are reported for the supplied field geometry.");
    if(window.s2DrainageAuditBuildChartSvg){
      const s2Svg=window.s2DrainageAuditBuildChartSvg(s2);
      const s2Png=await s1AuditorSvgToPng(s2Svg);
      body.push({image:s1PdfImageData(s2Png),fit:[760,396],alignment:"center",margin:[0,2,0,5]});
      p("Sentinel-2 time series: solid lines show interval means and dashed lines show medians (P50). Missing aggregation intervals are not interpolated.");
    }
    t(["Observation interval (UTC)","NDVI mean","NDVI P50","NDMI mean","NDMI P50","NDRE mean","NDRE P50","EVI mean","EVI P50","SAVI mean","SAVI P50","Sample pixels","No-data pixels"],s2.observations.map(o=>{const v=o.indices||{};const n=k=>v[k]||{};return [String(o.intervalFrom||o.date)+" to "+String(o.intervalTo||""),n("ndvi").mean??"Not supplied",n("ndvi").median??"Not supplied",n("ndmi").mean??"Not supplied",n("ndmi").median??"Not supplied",n("ndre").mean??"Not supplied",n("ndre").median??"Not supplied",n("evi").mean??"Not supplied",n("evi").median??"Not supplied",n("savi").mean??"Not supplied",n("savi").median??"Not supplied",Math.max(0,...Object.values(v).map(x=>x.sampleCount||0)),Math.max(0,...Object.values(v).map(x=>x.noDataCount||0))]}),5.8);
    t(["Interval","Index","Sample count","No-data count"],s2.observations.flatMap(o=>Object.entries(o.indices||{}).map(([key,v])=>[String(o.intervalFrom||o.date)+" to "+String(o.intervalTo||""),key.toUpperCase(),v.sampleCount??"Not supplied",v.noDataCount??"Not supplied"])),7);
    const s2Ordered=s2.observations.slice().sort((a,b)=>String(a.intervalFrom||a.date).localeCompare(String(b.intervalFrom||b.date)));
    const s2Missing=s2Ordered.slice(1).map((o,i)=>({from:String(s2Ordered[i].intervalTo||s2Ordered[i].date).slice(0,10),to:String(o.intervalFrom||o.date).slice(0,10)})).filter(g=>g.from&&g.to&&Date.parse(g.to+"T00:00:00Z")>Date.parse(g.from+"T00:00:00Z"));
    if(s2Missing.length)t(["Previous interval end","Next interval start","Unobserved gap"],s2Missing.map(g=>[g.from,g.to,Math.round((Date.parse(g.to+"T00:00:00Z")-Date.parse(g.from+"T00:00:00Z"))/86400000)+" days"]),7);
    t(["Sentinel-2 provenance","Value"],[["Worker",s2.worker||"seed-intelligence-eo"],["Worker status",s2.status||"Not supplied"],["Audit run ID",s2.auditRunId||context.auditRunId||"Not available"],["Audit evidence SHA-256",s2.evidenceSha256||context.evidenceSha256||"Not available"],["Platform request time (UTC)",s2.requestedAt||context.auditRequestedAt||"Not supplied"],["Provider measurement time",s2.measuredAt||"Not supplied"],["Worker response timestamp",s2.providerResponseTimestamp||"Not supplied"],["Request contract",s2.requestContract||"Not supplied"],["Spatial scope","Full imported KML Polygon/MultiPolygon plus bbox; provider geometryPixelCount="+(s2.geometryPixelCount??"not supplied")],["Requested range",s2.from+" to "+s2.to],["Observation count",s2.observations.length],["Aggregation interval","P5D; returned interval dates are not asserted to be individual scene acquisition timestamps"],["Cloud filter","maxCloudCoverage: 20%; mosaickingOrder: leastCC"],["Pixel metadata note","geometryPixelCount, sampleCount and noDataCount are separate provider fields; no arithmetic reconciliation is assumed"]]);
  } else {
    p(s2?.error ? "Sentinel-2 evidence was requested but could not be included: "+s2.error : "Sentinel-2 evidence was not requested or was unavailable for this report. Sentinel-1 findings remain independently reportable.");
  }
  h("3B. Sentinel-2 trend takeaways and relationship to candidate events");
  s1AuditorS2Takeaways(s2,events).forEach(x=>p("• "+x));
  p("Optical index trends complement radar timing but do not identify a drainage operation. Missing intervals are not interpolated, and trends spanning gaps must not be assigned to a specific event date.");
  h("4. Integrated evidence synthesis and preliminary screening conclusion");
  p(s1AuditorIntegratedConclusion(s2,events));
  h("5. Interpretation and screening findings");
  p(s1AuditorInterpretation(field));
  if(events.length)t(["Candidate signature","Last wet / water-related observation","First subsequent observation outside water-related bands","Detection interval (actual acquisition dates)","Signal basis","Confidence","Gap (days)"],events.map((e,i)=>["Signature "+(i+1),e.before.date,e.after.date,e.before.date+" to "+e.after.date,e.signalBasis,e.confidence,e.gapDays.toFixed(0)]),5.8);
  if(events.length)p("The detection interval is bounded by the last actual acquisition matching a water-related reference band and the next actual acquisition outside both water-related bands. The actual date and occurrence of drainage activity are not established by satellite observations alone and require independent field validation.");
  const dry=s1BackscatterDryIntervals(field.observations||[]);
  if(dry.length)t(["Interval","First acquisition","Last acquisition","Acquisition count"],dry.map((r,i)=>["Period "+(i+1),r[0].date,r[r.length-1].date,r.length]));
  h("5. Complete extracted observation records");
  p("These are field-level median backscatter statistics, not original full-resolution Sentinel-1 GRD raster pixels.");
  const obs=(field.rawRows||[]).map(r=>[r.acquisition_id,r.acquired_at,r.source_metadata?.statistics_time_range?(r.source_metadata.statistics_time_range.from+" to "+r.source_metadata.statistics_time_range.to):"Not retained",r.relative_orbit,r.orbit_direction,r.vv_db,r.vh_db,r.vv_minus_vh_db,r.pixel_count,r.source_metadata?.geometry_pixel_count??"Not returned",r.source_metadata?.valid_coverage_pct??"Not returned",Array.isArray(r.source_metadata?.product_names)?r.source_metadata.product_names.join(" | "):(r.source_metadata?.product_name||"Not retained in this observation")]);
  if(obs.length)t(["Acquisition ID","Acquired at (UTC)","Statistics time range (UTC)","Orbit","Pass","VV dB","VH dB","VV−VH dB","Valid pixels","Geometry pixels","Coverage %","Catalogue product"],obs,5.3);
  else p("No extracted observation rows are available for this field.");
  h("6. Reference bands and classification rule");
  t(["Reference label","VV range (dB)","VH range (dB)"],s1BackscatterReferenceBands().map(b=>[b.label,b.vv[0]+" to "+b.vv[1],b.vh[0]+" to "+b.vh[1]]));
  p("A reference match is assigned only when both VV and VH fall within the same paired band. Overlapping or unmatched observations are not forced into a class.");
  h("7. Field activity annotations");
  const annotations=(context.annotations||[]).filter(a=>String(a.field_record_id)===String(field.fieldId));
  if(annotations.length)t(["Event type","Event date","Notes","Created at"],annotations.map(a=>[a.event_type,a.event_date,a.notes||"",a.created_at||""]));
  else p("No user-entered planting, drainage or harvest annotations were found in this period.");
  p("These annotations are user-entered records. They are not satellite-detected events.");
  h("8. Processing and evidence provenance");
  t(["Parameter","Value"],[
    ["Report reference",ref],["Audit run ID",context.auditRunId||"Not available"],["Audit evidence record ID",context.auditEvidenceId||"Not available"],["Audit evidence SHA-256",context.evidenceSha256||"Not available"],["Audit requested at (UTC)",context.auditRequestedAt||"Not available"],["Sentinel-1 provider request timestamp (UTC)",field.sentinel1RequestedAt||"Not supplied"],["Sentinel-1 provider measurement timestamp (UTC)",field.sentinel1MeasuredAt||"Not supplied"],["Sentinel-1 Worker response timestamp (UTC)",field.sentinel1ProviderTimestamp||"Not supplied"],["Satellite source","Copernicus Sentinel-1 GRD, IW, dual-polarisation VV/VH"],
    ["Processing chain","Gamma0 terrain-corrected; orthorectified using Copernicus DEM 30 m"],
    ["Field statistic","Median of valid pixels within the complete imported KML polygon"],
    ["Processing version","S1-GRD-GAMMA0-TERRAIN-MEDIAN-KML-POLYGON-1.0"],["Observation-data SHA-256",context.observationHash],
    ["Database source","Fresh authenticated Sentinel-1 and Sentinel-2 provider requests; raw provider evidence is retained in public.drainage_audit_runs"],
    ["Extraction footprint","Complete imported KML polygon"],["Acquisition date range",context.from+" to "+context.to],
    ["Export timestamp",s1AuditorDate(context.generatedAt)]
  ]);
  h("9. Limitations and auditor notes");
  [
    "This report contains extracted field-level summary observations. It does not embed or replace original Sentinel-1 GRD scenes or per-pixel raster measurements.",
    "The observation footprint is the complete imported KML polygon. The stored point-on-surface coordinate is only a map reference and is not used for extraction.",
    "Reference bands are indicative and have not been locally calibrated for this field, crop stage, soil type or incidence geometry.",
    "Backscatter changes can be influenced by phenology, surface roughness, incidence geometry, mixed pixels and water conditions; a radar signature is not direct proof of a farmer's drainage operation.",
    "No daily values are interpolated. Drainage events shorter than the actual acquisition gap may be missed or only partially bounded.",
    "A missing signature is not proof of wetness or dryness. Raw observations are reported independently of signature detection.",
    "User-entered activity annotations are separate from satellite screening findings.",
    "Sentinel-2 request supplies the complete imported KML Polygon/MultiPolygon together with a derived bounding box; the bounding box does not replace the polygon geometry. Provider geometryPixelCount, sampleCount and noDataCount are separate provider-reported metadata fields and are not assumed to be arithmetically interchangeable. Optical observations can be affected by cloud, cloud shadow, haze, mixed pixels and crop phenology."
  ].forEach(x=>p("• "+x));
  h("10. Data completeness and evidence quality review");
  p("This is a completeness checklist, not an accuracy score or certification.");
  const quality=s1AuditorEvidenceQuality(field,map);t(quality[0],quality.slice(1),6.8);
  body.push({text:"11. Independent auditor verification and review record",style:"section",pageBreak:"before"});
  p("To be completed by the reviewing auditor. This page is not completed or approved by Sage Harvest Agro.");
  t(["Verification item","Auditor entry"],[
    ["Auditor / organisation","____________________________________________"],["Auditor designation","____________________________________________"],
    ["Review date","____________________________________________"],["Field visit date","____________________________________________"],
    ["Field / farmer identity checked","☐ Yes  ☐ No  ☐ Not checked"],["GPS boundary / coordinates checked","☐ Yes  ☐ No  ☐ Not checked"],
    ["Ground records reviewed","☐ Water-management log  ☐ Field register  ☐ Geotagged photos  ☐ Farmer statement"],
    ["Satellite evidence reviewed","☐ Sentinel-1 dates / VV / VH  ☐ Candidate transition  ☐ Sentinel-2 imagery / indices  ☐ Extraction footprint"],
    ["Material discrepancy identified","☐ No  ☐ Yes"],["Auditor assessment","☐ Consistent  ☐ Partially consistent  ☐ Not supported  ☐ Unable to conclude"],
    ["Evidence / document references","____________________________________________\n____________________________________________"],
    ["Auditor observations and limitations","____________________________________________\n____________________________________________\n____________________________________________"],
    ["Follow-up / action owner","____________________________________________"],["Auditor signature / date","____________________________________________"]
  ]);
  p("Independence statement: Auditor assessment, satellite screening outputs and field-team annotations are separate evidence categories.");
  h("12. Intellectual property and attribution notice");
  p("Originator attribution: Raja Vadlamani.","brand");
  p("The dMRV concept, framework, analytical methodology and report architecture presented in this report are attributed to Raja Vadlamani. This attribution is not, by itself, a legal determination of ownership of every element incorporated in the report.");
  p("The stated IP interest applies to original dMRV concept, framework, methodology and authored report structure to the extent rights subsist and are not subject to prior contractual or other rights.");
  p("Reproduction, adaptation, distribution, publication or commercial use of original framework or authored materials requires prior written permission, except where permitted by law or applicable written licence.");
  p("Sentinel-1 data, basemaps, libraries, platform services, trademarks and other third-party materials remain subject to their respective owners' terms, licences and attribution requirements.");
  p("Rights arising under employment, consultancy, service, funding or collaboration agreements remain subject to those agreements and applicable law.");
  p("For permissions or rights enquiries, contact the originator or relevant rights holder through an independently verified channel.");
  p("End of field report.");
  const def={
    pageSize:"A4",pageOrientation:"landscape",pageMargins:[28,38,28,42],
    info:{title:"Sage Harvest dMRV Sentinel-1 Field Audit Evidence Report",author:"Sage Harvest Agro"},
    defaultStyle:{font:"Roboto",fontSize:8.2,color:"#202939",lineHeight:1.12},
    styles:{brand:{fontSize:9,bold:true,color:"#1F5135",margin:[0,1,0,4]},subtitle:{fontSize:10,bold:true,color:"#344054"},title:{fontSize:16,bold:true,color:"#1F5135",margin:[0,4,0,5]},finding:{fontSize:11,bold:true,color:"#B45309",margin:[0,2,0,5]},section:{fontSize:11,bold:true,color:"#1F5135",margin:[0,10,0,5]}},
    content:body,
    footer:(page,pages)=>({columns:[{text:"Report ref: "+ref,margin:[28,0,0,0],fontSize:7,color:"#667085"},{text:"Page "+page+" of "+pages,alignment:"right",margin:[0,0,28,0],fontSize:7,color:"#667085"}],margin:[0,12,0,0]})
  };
  return await new Promise((resolve,reject)=>{try{window.pdfMake.createPdf(def).getBlob(blob=>blob?resolve(blob):reject(new Error("PDF renderer returned an empty file.")));}catch(error){reject(error);}});
}
async function s1PdfGenerateSelectedField() {
  const button=document.getElementById("s1AuditorSinglePdf"),status=document.getElementById("s1AuditorStatus");
  const setStatus=m=>{if(status)status.textContent=m;};
  if(!window.pdfMake){setStatus("PDF library did not load. Refresh the page and try again.");return;}
  if(typeof supabaseClient==="undefined"||!activeCompanyId){setStatus("An authenticated company session is required to generate the report.");return;}
  const id=s1BackscatterState?.selectedIds?.[0],record=s1BackscatterFields().find(f=>String(f.id)===String(id));
  if(!id||!record){setStatus("Select one eligible paddy/rice field first.");return;}
  const from=document.getElementById("s1From")?.value||s1BackscatterState.from,to=document.getElementById("s1To")?.value||s1BackscatterState.to;
  const bufferM=0;
  const orbitText=document.getElementById("s1Orbit")?.value||s1BackscatterState.relativeOrbit||"",direction=document.getElementById("s1Direction")?.value||s1BackscatterState.orbitDirection||"AUTO";
  if(!from||!to||from>to){setStatus("Choose a valid acquisition date range.");return;}
  if(button)button.disabled=true;
  try{
    setStatus("Retrieving saved Sentinel-1 observations for PDF report…");
    let query=supabaseClient.from("s1_backscatter_observations")
      .select("field_record_id,field_no,acquisition_id,acquired_at,relative_orbit,orbit_direction,vv_db,vh_db,vv_minus_vh_db,pixel_count,buffer_m,center_lat,center_lon,center_method,processing_version,source_metadata")
      .eq("company_id",activeCompanyId).eq("field_record_id",id).gte("acquired_at",from+"T00:00:00.000Z").lte("acquired_at",to+"T23:59:59.999Z").eq("buffer_m",0).eq("processing_version","S1-GRD-GAMMA0-TERRAIN-MEDIAN-KML-POLYGON-1.0").order("acquired_at",{ascending:true});
    if(orbitText)query=query.eq("relative_orbit",Number(orbitText));
    if(direction!=="AUTO")query=query.eq("orbit_direction",direction);
    const {data,error}=await query;if(error)throw new Error("Could not retrieve observations: "+error.message);
    const {data:anns,error:annError}=await supabaseClient.from("s1_backscatter_annotations").select("field_record_id,field_no,event_type,event_date,notes,created_at").eq("company_id",activeCompanyId).eq("field_record_id",id).gte("event_date",from).lte("event_date",to).order("event_date",{ascending:true});
    if(annError)throw new Error("Could not retrieve annotations: "+annError.message);
    const rawRows=data||[],observations=rawRows.map(r=>({acquisitionId:r.acquisition_id,date:String(r.acquired_at).slice(0,10),acquiredAt:r.acquired_at,relativeOrbit:Number(r.relative_orbit),orbitDirection:r.orbit_direction,vvDb:Number(r.vv_db),vhDb:Number(r.vh_db),vvMinusVhDb:Number(r.vv_minus_vh_db),pixelCount:Number(r.pixel_count)}));
    const meta=rawRows[0]||{},sourceMeta=meta.source_metadata||{},field={fieldId:String(record.id),fieldNo:record.fieldNo,bufferM:0,center:{latitude:meta.center_lat==null?null:Number(meta.center_lat),longitude:meta.center_lon==null?null:Number(meta.center_lon),method:meta.center_method||"No saved observation reference"},boundaryGeoJSON:sourceMeta.boundary_geojson||null,boundary:{boundaryVersionId:sourceMeta.boundary_version_id,fieldCode:sourceMeta.field_code,sourceReference:sourceMeta.source_reference,geometryType:sourceMeta.geometry_type,geometrySrid:sourceMeta.geometry_srid,areaM2:sourceMeta.geometry_area_m2,vertexCount:sourceMeta.geometry_vertex_count},observations,rawRows};
    const context={from,to,bufferM,relativeOrbit:orbitText,orbitDirection:direction,annotations:anns||[],generatedAt:new Date().toISOString()};
    if(window.s2DrainageAuditEnsureForField) await window.s2DrainageAuditEnsureForField(field,from,to);
    context.sentinel2=s1AuditorResolveSentinel2(field,from,to);
    context.observationHash=await s1PdfObservationHash(field);
    setStatus("Rendering PDF report, base map and observation graphs…");
    const blob=await s1PdfBuildReport(field,record,context);
    const pdfHash=window.crypto?.subtle?Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await blob.arrayBuffer())),b=>b.toString(16).padStart(2,"0")).join(""):"Not available";
    s1BackscatterDownload("SageHarvest_dMRV_Sentinel1_"+s1AuditorFieldLabel(record)+"_"+from+"_to_"+to+".pdf",blob);
    setStatus("PDF generated. Observation-data SHA-256: "+context.observationHash+" · Final PDF SHA-256: "+pdfHash+". The final PDF hash is calculated after file creation and is shown here for independent verification.");
  }catch(error){setStatus("PDF report generation failed: "+(error?.message||"Unknown error"));}
  finally{if(button)button.disabled=false;}
}
document.addEventListener("click",event=>{
  if(event.target?.closest?.("#s1AuditorSinglePdf"))window.s1PdfGenerateSelectedField?.();
  if(event.target?.closest?.("#s1AuditorPdfs"))window.s1PdfGenerateAllFields?.();
});

async function s1PdfGenerateAllFields() {
  const button=document.getElementById("s1AuditorPdfs"),status=document.getElementById("s1AuditorStatus");
  const setStatus=m=>{if(status)status.textContent=m;};
  if(!window.pdfMake||!window.JSZip){setStatus("PDF or ZIP library did not load. Refresh the page and try again.");return;}
  if(typeof supabaseClient==="undefined"||!activeCompanyId){setStatus("An authenticated company session is required to generate reports.");return;}
  const fields=s1BackscatterFields();
  if(!fields.length){setStatus("No eligible mapped paddy/rice fields are available.");return;}
  const from=document.getElementById("s1From")?.value||s1BackscatterState.from,to=document.getElementById("s1To")?.value||s1BackscatterState.to;
  const bufferM=0;
  const orbitText=document.getElementById("s1Orbit")?.value||s1BackscatterState.relativeOrbit||"",direction=document.getElementById("s1Direction")?.value||s1BackscatterState.orbitDirection||"AUTO";
  if(!from||!to||from>to){setStatus("Choose a valid acquisition date range.");return;}
  if(button)button.disabled=true;
  try{
    const ids=fields.map(f=>String(f.id)),allRows=[],annotations=[];
    setStatus("Retrieving saved observations for "+fields.length+" field reports…");
    for(let i=0;i<ids.length;i+=40){
      const batch=ids.slice(i,i+40);let offset=0;
      while(true){
        let q=supabaseClient.from("s1_backscatter_observations")
          .select("field_record_id,field_no,acquisition_id,acquired_at,relative_orbit,orbit_direction,vv_db,vh_db,vv_minus_vh_db,pixel_count,buffer_m,center_lat,center_lon,center_method,processing_version,source_metadata")
          .eq("company_id",activeCompanyId).in("field_record_id",batch)
          .gte("acquired_at",from+"T00:00:00.000Z").lte("acquired_at",to+"T23:59:59.999Z")
          .eq("buffer_m",0).eq("processing_version","S1-GRD-GAMMA0-TERRAIN-MEDIAN-KML-POLYGON-1.0").order("acquired_at",{ascending:true}).range(offset,offset+999);
        if(orbitText)q=q.eq("relative_orbit",Number(orbitText));
        if(direction!=="AUTO")q=q.eq("orbit_direction",direction);
        const {data,error}=await q;if(error)throw new Error("Could not retrieve observations: "+error.message);
        const page=data||[];allRows.push(...page);if(page.length<1000)break;offset+=1000;
      }
      const {data:annRows,error:annError}=await supabaseClient.from("s1_backscatter_annotations")
        .select("field_record_id,field_no,event_type,event_date,notes,created_at")
        .eq("company_id",activeCompanyId).in("field_record_id",batch)
        .gte("event_date",from).lte("event_date",to).order("event_date",{ascending:true});
      if(annError)throw new Error("Could not retrieve field activity annotations: "+annError.message);
      annotations.push(...(annRows||[]));
    }
    const grouped=new Map();
    allRows.forEach(row=>{const key=String(row.field_record_id),list=grouped.get(key)||[];list.push(row);grouped.set(key,list);});
    const zip=new window.JSZip();let complete=0;
    for(const record of fields){
      const rawRows=(grouped.get(String(record.id))||[]).slice().sort((a,b)=>String(a.acquired_at).localeCompare(String(b.acquired_at)));
      const pairs=new Map();
      rawRows.forEach(row=>{const key=row.relative_orbit+"|"+row.orbit_direction,list=pairs.get(key)||[];list.push(row);pairs.set(key,list);});
      const selected=[...pairs.values()].sort((a,b)=>b.length-a.length)[0]||[];
      const meta=selected[0]||rawRows[0]||{};
      const observations=rawRows.map(r=>({acquisitionId:r.acquisition_id,date:String(r.acquired_at).slice(0,10),acquiredAt:r.acquired_at,relativeOrbit:Number(r.relative_orbit),orbitDirection:r.orbit_direction,vvDb:Number(r.vv_db),vhDb:Number(r.vh_db),vvMinusVhDb:Number(r.vv_minus_vh_db),pixelCount:Number(r.pixel_count)}));
      const sourceMeta=meta.source_metadata||{},field={fieldId:String(record.id),fieldNo:record.fieldNo,bufferM:0,center:{latitude:meta.center_lat==null?null:Number(meta.center_lat),longitude:meta.center_lon==null?null:Number(meta.center_lon),method:meta.center_method||"No saved observation reference"},boundaryGeoJSON:sourceMeta.boundary_geojson||null,boundary:{boundaryVersionId:sourceMeta.boundary_version_id,fieldCode:sourceMeta.field_code,sourceReference:sourceMeta.source_reference,geometryType:sourceMeta.geometry_type,geometrySrid:sourceMeta.geometry_srid,areaM2:sourceMeta.geometry_area_m2,vertexCount:sourceMeta.geometry_vertex_count},observations,rawRows};
      const context={from,to,bufferM,relativeOrbit:orbitText,orbitDirection:direction,annotations:annotations.filter(a=>String(a.field_record_id)===String(record.id)),generatedAt:new Date().toISOString()};
      if(window.s2DrainageAuditEnsureForField) await window.s2DrainageAuditEnsureForField(field,from,to);
    context.sentinel2=s1AuditorResolveSentinel2(field,from,to);
      context.observationHash=await s1PdfObservationHash(field);
      setStatus("Building PDF "+(complete+1)+" of "+fields.length+" · "+record.fieldNo+"…");
      const blob=await s1PdfBuildReport(field,record,context);
      zip.file("Sentinel1_Auditor_Report_"+s1AuditorFieldLabel(record)+".pdf",blob);
      complete++;
    }
    setStatus("Packaging "+complete+" PDF field reports…");
    const archive=await zip.generateAsync({type:"blob",compression:"DEFLATE",compressionOptions:{level:6}});
    s1BackscatterDownload("Sentinel1_Auditor_PDF_Reports_"+from+"_to_"+to+".zip",archive);
    setStatus("Created "+complete+" separate PDF field reports. Each PDF contains its observation-data SHA-256. The final ZIP is not a substitute for retaining each PDF's own file hash.");
  }catch(error){setStatus("Batch PDF report generation failed: "+(error?.message||"Unknown error"));}
  finally{if(button)button.disabled=false;}
}

