/* SDE Beta-style PDF report generator.
   Uses the Beta report's pdfMake document architecture and visual system, adapted to
   immutable, run-scoped SDE evidence. Beta-aligned candidate-event screening is shown as an indirect radar proxy, not field confirmation. */
(() => {
  const GREEN = "#1F5135", PALE = "#EAF0EB", INK = "#202939", MUTED = "#667085";
  const esc = v => String(v ?? "—").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  const dateOnly = v => v ? String(v).slice(0,10) : "Not supplied";
  const fmt = v => v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? "—" : Number(v).toFixed(4);
  const hashShort = v => v ? String(v) : "Not recorded";
  const safe = v => String(v ?? "").replace(/[^A-Za-z0-9-]/g,"").slice(0,28);
  function table(headers, rows, size=7) {
    const body=[headers.map(x=>({text:String(x),bold:true,color:"#FFFFFF",fillColor:GREEN,fontSize:size,margin:[3,4,3,4]}))];
    (rows?.length?rows:[["No records available for this run."]]).forEach(row=>{
      const values=headers.length===1?row:[...row];
      body.push(values.map(v=>({text:String(v ?? "—"),fontSize:size,color:INK,margin:[3,3,3,3],noWrap:false})));
    });
    return {table:{headerRows:1,keepWithHeaderRows:1,dontBreakRows:true,widths:headers.map(()=>"*"),body},layout:{hLineColor:() => "#CBD5CE",vLineColor:() => "#D7DFD9",paddingLeft:()=>4,paddingRight:()=>4,paddingTop:()=>3,paddingBottom:()=>3},margin:[0,4,0,9]};
  }
  function svgData(svg) { return svg; }
  const referenceBands = [
    {key:"flooded",label:"Open / potentially flooded",vv:[-18,-15],vh:[-24,-21]},
    {key:"dry",label:"Dry-like bare-soil signature",vv:[-16,-13],vh:[-22,-19]},
    {key:"wet",label:"Wet / potentially saturated soil",vv:[-12,-8],vh:[-18,-15]},
    {key:"vegetated",label:"Vegetation-influenced rice signature",vv:[-10,-6],vh:[-16,-12]}
  ];
  function classifyS1(row) {
    const vv=Number(row.vvDb),vh=Number(row.vhDb);
    if(!Number.isFinite(vv)||!Number.isFinite(vh))return null;
    const matches=referenceBands.filter(b=>vv>=b.vv[0]&&vv<=b.vv[1]&&vh>=b.vh[0]&&vh<=b.vh[1]);
    return matches.length===1?matches[0]:null;
  }
  function singleDrainageEvents(rows) {
    const ordered=(rows||[]).slice().sort((a,b)=>a.date.localeCompare(b.date)),events=[];
    for(let i=1;i<ordered.length;i++){
      const before=ordered[i-1],after=ordered[i],bc=classifyS1(before),ac=classifyS1(after);
      const gapDays=(Date.parse(after.date+"T00:00:00Z")-Date.parse(before.date+"T00:00:00Z"))/86400000;
      const valid=[before.vvDb,before.vhDb,after.vvDb,after.vhDb].every(v=>Number.isFinite(Number(v)));
      const waterBefore=["flooded","wet"].includes(bc?.key),waterAfter=["flooded","wet"].includes(ac?.key);
      if(valid&&waterBefore&&!waterAfter&&gapDays>0&&gapDays<=18){
        events.push({before,after,start:before.date,end:after.date,gapDays,
          signalBasis:bc.key==="flooded"?"Open-water-like signature exit":"Wet/saturated signature exit",
          confidence:bc.key==="flooded"?"Moderate screening signal":"Low screening signal",
          vvChange:Number(after.vvDb)-Number(before.vvDb),vhChange:Number(after.vhDb)-Number(before.vhDb),
          differenceChange:Number(after.vvMinusVhDb)-Number(before.vvMinusVhDb)});
      }
    }
    return events;
  }
  function polygonSvg(boundary) {
    const g=boundary?.geometry_geojson;
    if(!g || !["Polygon","MultiPolygon"].includes(g.type)) return null;
    const polys=g.type==="Polygon"?[g.coordinates]:g.coordinates;
    const points=polys.flat(2).filter(p=>Array.isArray(p)&&Number.isFinite(Number(p[0]))&&Number.isFinite(Number(p[1])));
    if(!points.length)return null;
    const xs=points.map(p=>Number(p[0])),ys=points.map(p=>Number(p[1]));
    const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
    const W=900,H=400,P=30,scale=Math.min((W-2*P)/(maxX-minX||1),(H-2*P)/(maxY-minY||1));
    const ox=(W-(maxX-minX)*scale)/2,oy=(H-(maxY-minY)*scale)/2;
    const paths=polys.map(poly=>poly.map(ring=>ring.map((p,i)=>((i?"L":"M")+(ox+(Number(p[0])-minX)*scale).toFixed(1)+","+(H-oy-(Number(p[1])-minY)*scale).toFixed(1))).join(" ")+" Z").join(" ")).join(" ");
    return "<svg xmlns='http://www.w3.org/2000/svg' width='900' height='400' viewBox='0 0 900 400'><rect width='900' height='400' fill='#F5F7F4'/><path d='"+paths+"' fill='#E6C56A' fill-opacity='.38' stroke='#B58A2B' stroke-width='3' fill-rule='evenodd'/><text x='18' y='24' font-size='14' fill='#52645A'>Registered KML polygon · geometry only · no basemap</text><text x='18' y='386' font-size='12' fill='#52645A'>Not a cadastral survey</text></svg>";
  }
  function lineChartSvg(rows, keys, labels, title, events=[]) {
    const ordered=rows.slice().sort((a,b)=>a.date.localeCompare(b.date));
    if(!ordered.length)return null;
    const W=1100,H=660,left=100,right=35,top=68,panelH=132,gap=65;
    const dates=ordered.map(r=>Date.parse(r.date+"T00:00:00Z")).filter(Number.isFinite);
    if(!dates.length)return null;
    const minT=Math.min(...dates),maxT=Math.max(...dates),span=Math.max(1,maxT-minT);
    const x=date=>left+(Date.parse(date+"T00:00:00Z")-minT)/span*(W-left-right);
    const colors=["#2563eb","#0f766e","#b45309"];
    let body="<rect width='"+W+"' height='"+H+"' fill='#ffffff'/><text x='"+(W/2)+"' y='30' text-anchor='middle' font-family='Arial' font-size='18' font-weight='700' fill='#172033'>"+esc(title)+"</text>";
    keys.forEach((key,index)=>{
      const y0=top+index*(panelH+gap),vals=ordered.map(r=>Number(r[key])).filter(Number.isFinite);
      if(!vals.length)return;
      const lo=Math.min(...vals),hi=Math.max(...vals),pad=Math.max(.8,(hi-lo)*.15),low=lo-pad,high=hi+pad;
      const y=v=>y0+((high-v)/(high-low||1))*panelH;
      body+="<text x='"+left+"' y='"+(y0-17)+"' font-family='Arial' font-size='16' font-weight='700' fill='"+colors[index]+"'>"+esc(labels[index])+"</text>";
      for(let t=0;t<5;t++){
        const value=high-(high-low)*t/4,py=y(value);
        body+="<line x1='"+left+"' y1='"+py+"' x2='"+(W-right)+"' y2='"+py+"' stroke='#d9dee7'/><text x='"+(left-12)+"' y='"+(py+4)+"' text-anchor='end' font-family='Arial' font-size='11' fill='#344054'>"+value.toFixed(1)+"</text>";
      }
      events.forEach(event=>{
        const sx=Math.max(left,x(event.start)),ex=Math.min(W-right,x(event.end));
        if(ex>sx)body+="<rect x='"+sx+"' y='"+y0+"' width='"+(ex-sx)+"' height='"+panelH+"' fill='#dc2626' opacity='.16'><title>Candidate single drainage transition: "+esc(event.start)+" to "+esc(event.end)+"</title></rect>";
      });
      let segment=[];
      const flush=()=>{if(segment.length>1)body+="<polyline points='"+segment.map(r=>x(r.date).toFixed(1)+","+y(Number(r[key])).toFixed(1)).join(" ")+"' fill='none' stroke='"+colors[index]+"' stroke-width='3' stroke-linejoin='round'/>";segment=[];};
      ordered.forEach(row=>{
        const value=Number(row[key]);
        if(!Number.isFinite(value)){flush();return;}
        if(segment.length&&(Date.parse(row.date+"T00:00:00Z")-Date.parse(segment[segment.length-1].date+"T00:00:00Z"))/86400000>18)flush();
        segment.push(row);
      });flush();
      ordered.forEach(row=>{
        const value=Number(row[key]);if(!Number.isFinite(value))return;
        body+="<circle cx='"+x(row.date).toFixed(1)+"' cy='"+y(value).toFixed(1)+"' r='4.5' fill='"+colors[index]+"'><title>"+esc(row.date+" · "+labels[index]+" "+value.toFixed(2))+"</title></circle>";
      });
      body+="<line x1='"+left+"' y1='"+(y0+panelH)+"' x2='"+(W-right)+"' y2='"+(y0+panelH)+"' stroke='#667085'/>";
      if(events.length)body+="<text x='"+(W-right-4)+"' y='"+(y0+15)+"' text-anchor='end' font-family='Arial' font-size='10' font-weight='700' fill='#b91c1c'>Red shade: acquisition-bounded candidate transition interval</text>";
    });
    const tickCount=Math.min(6,ordered.length);
    const tickIndexes=new Set(Array.from({length:tickCount},(_,i)=>Math.round(i*(ordered.length-1)/(tickCount-1||1))));
    const bottomY=top+(keys.length-1)*(panelH+gap)+panelH;
    ordered.forEach((row,i)=>{
      if(tickIndexes.has(i))body+="<text x='"+x(row.date)+"' y='"+(bottomY+22)+"' text-anchor='middle' font-family='Arial' font-size='11' fill='#344054'>"+esc(row.date)+"</text>";
    });
    body+="<text x='"+(W/2)+"' y='"+(H-12)+"' text-anchor='middle' font-family='Arial' font-size='12' fill='#344054'>Actual acquisition dates only · no daily interpolation</text>";
    return "<svg xmlns='http://www.w3.org/2000/svg' width='"+W+"' height='"+H+"' viewBox='0 0 "+W+" "+H+"'>"+body+"</svg>";
  }
  function s2ChartSvg(rows) {
    const keys=["ndvi","ndmi","ndre","evi","savi"],names=["NDVI","NDMI","NDRE","EVI","SAVI"];
    const W=900,H=470,left=55,right=875,panelStep=90;
    const parsed=keys.map(key=>rows.map(o=>({d:Date.parse(o.aggregation_start||""),mean:Number(o.indices?.[key]?.mean),median:Number(o.indices?.[key]?.median)})).filter(x=>Number.isFinite(x.d)&&(Number.isFinite(x.mean)||Number.isFinite(x.median))));
    const tickCount=Math.min(5,Math.max(0,...parsed.map(v=>v.length)));
    const maxLength=Math.max(0,...parsed.map(v=>v.length));
    const tickIndexes=new Set(Array.from({length:tickCount},(_,i)=>Math.round(i*(maxLength-1)/(tickCount-1||1))));
    const panels=parsed.map((vals,k)=>{
      if(!vals.length)return "";
      const all=vals.flatMap(v=>[v.mean,v.median]).filter(Number.isFinite),lo=Math.min(...all),hi=Math.max(...all),mn=Math.min(...vals.map(v=>v.d)),mx=Math.max(...vals.map(v=>v.d)),top=10+k*panelStep,bottom=top+57;
      const x=v=>left+(v-mn)/(mx-mn||1)*(right-left),y=v=>bottom-(v-lo)/(hi-lo||1)*40;
      const path=field=>vals.filter(v=>Number.isFinite(v[field])).map((v,i)=>(i?"L":"M")+x(v.d).toFixed(1)+","+y(v[field]).toFixed(1)).join(" ");
      const dateLabels=k===keys.length-1?vals.map((v,i)=>tickIndexes.has(i)?"<text x='"+x(v.d)+"' y='"+(bottom+17)+"' font-size='10' text-anchor='middle' fill='#52645A'>"+new Date(v.d).toISOString().slice(5,10)+"</text>":"").join(""):"";
      return "<text x='8' y='"+(top+12)+"' font-size='13' font-weight='700' fill='"+GREEN+"'>"+names[k]+" · mean / median</text><line x1='"+left+"' y1='"+bottom+"' x2='"+right+"' y2='"+bottom+"' stroke='#CBD5CE'/><path d='"+path("mean")+"' fill='none' stroke='#167C68' stroke-width='2.5'/><path d='"+path("median")+"' fill='none' stroke='#167C68' stroke-width='2' stroke-dasharray='5 4' opacity='.65'/>"+vals.filter(v=>Number.isFinite(v.mean)).map(v=>"<circle cx='"+x(v.d)+"' cy='"+y(v.mean)+"' r='3' fill='#167C68'/>").join("")+dateLabels;
    }).join("");
    return "<svg xmlns='http://www.w3.org/2000/svg' width='900' height='"+H+"' viewBox='0 0 900 "+H+"'>"+panels+"</svg>";
  }
  async function generate({run,field,boundary,observations}) {
    if(!window.pdfMake)throw new Error("PDF library did not load. Refresh the page and try again.");
    const generatedAt=new Date().toISOString(),summary=run.summary||{};
    const s1=observations.filter(o=>o.sensor==="S1"),s2=observations.filter(o=>o.sensor==="S2");
    const s1Rows=s1.map(o=>({date:dateOnly(o.acquired_at),vvDb:Number(o.vv_median_db),vhDb:Number(o.vh_median_db),vvMinusVhDb:Number(o.vv_median_db)-Number(o.vh_median_db),source:o}));
    const events=singleDrainageEvents(s1Rows);
    const classified=s1Rows.map(o=>({row:o,classification:classifyS1(o)}));
    const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(observations))).then(b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join(""));
    const ref="SH-dMRV-"+generatedAt.slice(0,10).replaceAll("-","")+"-"+safe(field.field_code||"FIELD")+"-"+String(run.id).slice(0,8).toUpperCase();
    const body=[];
    const section=x=>body.push({text:x,style:"section",keepWithNext:true});
    const para=(x,style="body")=>body.push({text:String(x??""),style,margin:[0,1,0,5]});
    const addTable=(h,r,size)=>body.push(table(h,r,size));
    body.push({text:"SAGE HARVEST · SEED PRODUCTION INTELLIGENCE",style:"brand",alignment:"center"});
    body.push({text:"dMRV – Multi-sensor Satellite Evidence for Drainage Event Screening",style:"subtitle",alignment:"center"});
    body.push({text:"FIELD AUDIT EVIDENCE REPORT · "+field.field_code,style:"title"});
    para("dMRV CONCEPT & FRAMEWORK ORIGINATOR: RAJA VADLAMANI","brand");
    para("Intellectual property attribution: Original dMRV concept, framework, analytical methodology and report architecture attributed to Raja Vadlamani. See the Intellectual Property and Attribution Notice at the end of this report.");
    para("Report reference: "+ref,"brand"); para("Generated: "+generatedAt+" UTC"); para("Observation-data SHA-256: "+hash);
    section("1. Executive summary and field identification");
    para("Finding: "+(events.length?events.length+" candidate single drainage transition(s) identified":"No candidate single drainage transition identified"),"finding");
    para("Scientific status: BETA-ALIGNED RADAR SCREENING ONLY · Not field confirmation.");
    para("A candidate transition is flagged when one actual acquisition matches a paired open-water-like or wet/saturated reference band and the next acquisition matches neither water-related band, within an observation gap of 18 days or less. The red chart band spans the two actual acquisition dates. It is not a confirmed drainage date, a continuous observation window, or proof of farmer action. Indicative bands are not locally calibrated.","warning");
    addTable(["FIELD REFERENCE","CROP","RUN ID"],[[field.field_code,field.crop,run.id]],7);
    addTable(["MONITORING PERIOD","BOUNDARY VERSION","BOUNDARY SHA-256"],[[(run.monitoring_start||"—")+" to "+(run.monitoring_end||"—"),boundary?.version_no??summary.boundary_version??"Not recorded",boundary?.source_sha256||summary.boundary_sha256||"Not recorded"]],6.5);
    addTable(["RUN STATUS","SENTINEL-1 OBSERVATIONS","SENTINEL-2 P5D COMPOSITES"],[[String(run.status||"unknown").toUpperCase(),s1.length,s2.length]],7);
    section("2. Geospatial field identification and observation footprint");
    const polygon=polygonSvg(boundary);
    if(polygon)body.push({svg:svgData(polygon),fit:[760,350],alignment:"center",margin:[0,3,0,5]});
    else para("Registered polygon geometry is not available in the selected boundary record. No substitute point buffer is drawn.","muted");
    para("Extraction footprint: complete registered KML polygon. The point-on-surface is a reference only and is not used as an extraction buffer. This report displays the retained polygon geometry without substituting an unverified basemap or cadastral layer.");
    addTable(["Geospatial evidence","Recorded value"],[
      ["Geometry type",boundary?.geometry_geojson?.type||"Not retained"],["Boundary version",boundary?.version_no??"Not recorded"],
      ["Area",boundary?.area_m2?Number(boundary.area_m2).toLocaleString("en-IN")+" m²":"Not recorded"],["Vertices",boundary?.vertex_count??"Not recorded"],
      ["Original KML",boundary?.original_filename||"Not recorded"],["Boundary source SHA-256",boundary?.source_sha256||"Not recorded"],
      ["Location verification",field.location_verified_status||"UNABLE_TO_VERIFY"]
    ],7);
    section("3. Satellite observation graphs");
    para("Sentinel-1 · VV, VH and VV−VH backscatter","subhead");
    const s1Svg=lineChartSvg(s1Rows,["vvDb","vhDb","vvMinusVhDb"],["VV (dB)","VH (dB)","VV − VH (dB)"],"Sentinel-1 field backscatter · "+field.field_code,events);
    if(s1Svg)body.push({svg:s1Svg,fit:[760,455],alignment:"center",margin:[0,2,0,5]});else para("No Sentinel-1 acquisitions were saved in this run.");
    para("VV, VH and VV−VH are plotted at actual acquisition dates. Red shading marks each candidate detection interval between the preceding water-related acquisition and the next acquisition outside both water-related bands. Gaps are not interpolated; line segments are broken when the gap exceeds 18 days.");
    section("3A. Sentinel-2 complementary optical evidence");
    const s2Svg=s2ChartSvg(s2);
    if(s2Svg)body.push({svg:s2Svg,fit:[760,400],alignment:"center",margin:[0,2,0,5]});else para("No Sentinel-2 composites were saved in this run.");
    para("Sentinel-2 values are five-day aggregation composites (P5D). Interval start and end dates are not individual scene acquisition timestamps. Provider sampleCount, noDataCount and geometryPixelCount are retained as separate fields and are not assumed to reconcile arithmetically.");
    const idx=["ndvi","ndmi","ndre","evi","savi"];
    addTable(["Observation interval (UTC)","NDVI mean","NDVI P50","NDMI mean","NDMI P50","NDRE mean","NDRE P50","EVI mean","EVI P50","SAVI mean","SAVI P50","Sample count","No-data count","Geometry pixels","Quality flags"],
      s2.map(o=>{const v=o.indices||{},pm=o.provider_metadata||{};return [dateOnly(o.aggregation_start)+" to "+dateOnly(o.aggregation_end),...idx.flatMap(k=>[fmt(v[k]?.mean),fmt(v[k]?.median)]),pm.sample_count??pm.sampleCount??"Not supplied",pm.no_data_count??pm.noDataCount??"Not supplied",pm.geometry_pixel_count??pm.geometryPixelCount??"Not supplied",(o.quality_flags||[]).join(", ")||"—"];}),5.2);
    section("3B. Sentinel-2 trend takeaways and relationship to candidate events");
    para("Sentinel-2 provides complementary optical context. Its P5D intervals are not individual acquisition dates and are not used to create, move or confirm the Sentinel-1 candidate event dates. Event-specific optical corroboration is reported only where an actual P5D interval overlaps the radar detection interval.");
    section("4. Integrated evidence synthesis and preliminary screening conclusion");
    para("Sentinel-1 extraction saved "+s1.length+" acquisition-level observation(s) and flagged "+events.length+" candidate transition(s) under the Beta single-event screening rule. Sentinel-2 saved "+s2.length+" P5D interval(s) as complementary evidence. These results are screening outputs only. Independent water-management logs, field registers, geotagged photographs and auditor field checks are required before any compliance conclusion.");
    section("5. Interpretation and screening findings");
    para(classified.filter(x=>x.classification).length+" of "+s1Rows.length+" Sentinel-1 observation(s) matched exactly one paired reference band; "+classified.filter(x=>!x.classification).length+" did not match exactly one band. The indicative reference ranges are not locally calibrated. A candidate single drainage transition requires a preceding open-water-like or wet/saturated paired-band match followed by an acquisition outside both water-related bands; complete moisture depletion and a second dry-like acquisition are not required.");
    if(events.length){
      addTable(["Candidate","Last water-related acquisition","First subsequent acquisition outside water-related bands","Detection interval","Signal basis","Screening signal","Gap (days)"],
        events.map((e,i)=>["Candidate "+(i+1),e.before.date,e.after.date,e.start+" to "+e.end,e.signalBasis,e.confidence,e.gapDays.toFixed(0)]),5.8);
      events.forEach((e,i)=>{
        para("Candidate single drainage event "+(i+1)+": "+e.start+" to "+e.end+". Previous acquisition "+e.before.date+" matched the "+classifyS1(e.before)?.label+" reference band; acquisition "+e.after.date+" no longer matched either water-related band ("+e.gapDays+"-day observation gap). VV change: "+e.vvChange.toFixed(2)+" dB; VH change: "+e.vhChange.toFixed(2)+" dB; VV−VH change: "+e.differenceChange.toFixed(2)+" dB. This is a candidate transition consistent with recession of a water-related radar signature, not proof of the farmer physically opening a drain.","body");
      });
    }else{
      para("No candidate single drainage transition was identified under the Beta rule for the available acquisition sequence.");
    }
    para("The legacy persistent dry-like period view is separate and requires at least two consecutive dry-like reference-band matches. A single dry-like match is not treated as a persistent period.");
    section("5A. Complete extracted Sentinel-1 observation records");
    para("Field-level median backscatter statistics; these are not original full-resolution Sentinel-1 GRD raster pixels.");
    addTable(["Acquired at (UTC)","Orbit","Pass","VV dB","VH dB","VV−VH dB","Valid pixels","Geometry pixels","Raw response SHA-256"],
      s1.map(o=>[dateOnly(o.acquired_at),o.relative_orbit??"—",o.orbit_direction??"—",fmt(o.vv_median_db),fmt(o.vh_median_db),fmt(Number(o.vv_median_db)-Number(o.vh_median_db)),o.valid_pixel_count??"—",o.provider_metadata?.geometry_pixel_count??o.provider_metadata?.geometryPixelCount??"—",o.raw_response_sha256||"Not recorded"]),5.6);
    section("5B. Complete extracted Sentinel-2 observation records");
    addTable(["Interval start (UTC)","Interval end (UTC)","NDVI mean / P50","NDMI mean / P50","NDRE mean / P50","EVI mean / P50","SAVI mean / P50","Valid pixels","No-data pixels","Quality flags"],
      s2.map(o=>[dateOnly(o.aggregation_start),dateOnly(o.aggregation_end),...idx.map(k=>fmt(o.indices?.[k]?.mean)+" / "+fmt(o.indices?.[k]?.median)),o.valid_pixel_count??"Not reported",o.no_data_pixel_count??"Not reported",(o.quality_flags||[]).join(", ")||"—"]),6);
    section("6. Reference bands and classification rule");
    para("The following paired reference ranges are the same indicative screening bands used by the Beta single-event rule. A match is assigned only when both VV and VH fall within the same paired band. Overlapping or unmatched observations are not forced into a class.");
    addTable(["Reference label","VV range (dB)","VH range (dB)"],[
      ["Open / potentially flooded","−18 to −15","−24 to −21"],["Dry-like bare-soil signature","−16 to −13","−22 to −19"],
      ["Wet / potentially saturated soil","−12 to −8","−18 to −15"],["Vegetation-influenced rice signature","−10 to −6","−16 to −12"]
    ],7);
    addTable(["Acquisition date","VV (dB)","VH (dB)","VV−VH (dB)","Paired reference classification"],
      classified.map(x=>[x.row.date,fmt(x.row.vvDb),fmt(x.row.vhDb),fmt(x.row.vvMinusVhDb),x.classification?.label||"No direct paired reference-band match"]),6);
    section("7. Field activity annotations");
    para("No SDE field-activity annotation source is currently connected to this report. Planting, drainage and harvest actions are therefore unavailable here and are not inferred from satellite data.");
    section("8. Processing and evidence provenance");
    const uniq=key=>[...new Set(observations.map(o=>o[key]).filter(Boolean))].join("; ")||"Not retained";
    addTable(["Parameter","Value"],[
      ["Report reference",ref],["Audit run ID",run.id],["Run status",run.status],["Audit requested at (UTC)",run.requested_at],["Audit completed at (UTC)",run.completed_at],
      ["Monitoring period",(run.monitoring_start||"Not supplied")+" to "+(run.monitoring_end||"Not supplied")],["Boundary version",boundary?.version_no??summary.boundary_version??"Not recorded"],
      ["Boundary SHA-256",boundary?.source_sha256||summary.boundary_sha256||"Not recorded"],["Configuration SHA-256",summary.config_sha256||"Not supplied"],
      ["S1 processing versions",uniq("processing_version")],["S1 raw response hashes",s1.map(o=>o.raw_response_sha256).filter(Boolean).join("; ")||"Not retained"],
      ["S2 raw response hashes",s2.map(o=>o.raw_response_sha256).filter(Boolean).join("; ")||"Not retained"],
      ["S1 raw evidence paths",s1.map(o=>o.raw_response_path).filter(Boolean).join("; ")||"Not retained"],
      ["S2 raw evidence paths",s2.map(o=>o.raw_response_path).filter(Boolean).join("; ")||"Not retained"],
      ["Observation-data SHA-256",hash],["Extraction footprint","Complete registered KML polygon"],["Export timestamp (UTC)",generatedAt]
    ],6.2);
    section("9. Limitations and auditor notes");
    [
      "This report contains field-level summary observations; it does not embed original Sentinel-1 GRD scenes or per-pixel raster measurements.",
      "Sentinel-1 backscatter is not a direct soil-moisture measurement and does not prove drainage or farmer action.",
      "Sentinel-2 P5D interval dates are aggregation windows, not individual acquisition timestamps.",
      "Cloud, cloud shadow, haze, phenology, surface roughness, incidence geometry and mixed pixels can affect the observed statistics.",
      "Missing acquisitions and aggregation intervals are genuine evidence gaps; no daily interpolation is applied.",
      "Provider geometryPixelCount, sampleCount and noDataCount are separate metadata fields and must not be treated as interchangeable.",
      "Reference bands are indicative and have not been locally calibrated for this field, crop stage, soil type or incidence geometry.",
      "No drainage event, soil dryness, farmer action, methodology compliance or carbon-credit eligibility is established by this report."
    ].forEach(x=>para("• "+x));
    section("10. Data completeness and evidence quality review");
    para("This is a completeness checklist, not an accuracy score, certification or validation result.");
    const gaps=s2.slice().sort((a,b)=>String(a.aggregation_start).localeCompare(String(b.aggregation_start))).slice(1).map((o,i,arr)=>({o,i}));
    const s2Ordered=s2.slice().sort((a,b)=>String(a.aggregation_start).localeCompare(String(b.aggregation_start)));
    const gapDays=s2Ordered.slice(1).map((o,i)=>Math.round((Date.parse(o.aggregation_start)-Date.parse(s2Ordered[i].aggregation_end))/86400000)).filter(n=>n>0);
    addTable(["Evidence dimension","Observed result","Review indicator"],[
      ["Sentinel-1 observations",s1.length,"Available"],["Sentinel-2 P5D composites",s2.length,"Available"],
      ["S1 acquisition date range",s1.length?dateOnly(s1[0].acquired_at)+" to "+dateOnly(s1[s1.length-1].acquired_at):"No observations","Actual acquisition dates"],
      ["S2 interval range",s2.length?dateOnly(s2Ordered[0].aggregation_start)+" to "+dateOnly(s2Ordered[s2Ordered.length-1].aggregation_end):"No composites","P5D aggregation windows"],
      ["S1 unique acquisition keys",new Set(s1.map(o=>o.acquisition_key)).size,"Check against saved row count"],
      ["S2 unique intervals",new Set(s2.map(o=>String(o.aggregation_start)+"|"+String(o.aggregation_end))).size,"Check against saved row count"],
      ["Quality flags",observations.reduce((n,o)=>n+(o.quality_flags||[]).length,0),"Review flagged observations"],
      ["Largest S2 interval gap",gapDays.length?Math.max(...gapDays)+" days":"Not calculable","Inspect temporal continuity"],
      ["Boundary geometry",boundary?.geometry_geojson?.type||"Not available","Registered geometry only"],["Scientific interpretation","BETA-ALIGNED RADAR SCREENING ONLY","NOT FIELD CONFIRMATION"]
    ],7);
    body.push({text:"11. Independent auditor verification and review record",style:"section",pageBreak:"before"});
    para("To be completed by the reviewing auditor. This page is not completed or approved by Sage Harvest Agro.");
    addTable(["Verification item","Auditor entry"],[
      ["Auditor / organisation","____________________________________________"],["Auditor designation","____________________________________________"],["Review date","____________________________________________"],
      ["Field visit date (if applicable)","____________________________________________"],["Field / farmer identity checked","☐ Yes  ☐ No  ☐ Not checked"],
      ["GPS boundary / coordinates checked","☐ Yes  ☐ No  ☐ Not checked"],["Ground records reviewed","☐ Water-management log  ☐ Field register  ☐ Geotagged photos  ☐ Farmer statement"],
      ["Satellite evidence reviewed","☐ Sentinel-1 dates / VV / VH  ☐ Sentinel-2 indices  ☐ Extraction footprint"],
      ["Material discrepancy identified","☐ No  ☐ Yes · details below"],["Auditor assessment","☐ Consistent with records reviewed  ☐ Partially consistent  ☐ Not supported  ☐ Unable to conclude"],
      ["Evidence / document references","__________________________________________________"],["Auditor observations and limitations","__________________________________________________"],
      ["Follow-up required / action owner","__________________________________________________"],["Auditor signature / date","__________________________________________________"]
    ],7);
    para("Independence statement: The auditor's assessment, satellite-derived observations and field-team annotations are separate evidence categories.");
    section("12. Intellectual property and attribution notice");
    para("Originator attribution: Raja Vadlamani.","brand");
    para("The dMRV concept, framework, analytical methodology and report architecture presented in this report are attributed to Raja Vadlamani. This attribution identifies the stated originator of the dMRV framework; it is not, by itself, a legal determination of ownership of every element incorporated in the report.");
    para("This notice communicates the originator's intellectual property interest in the original dMRV concept, framework, methodology and authored report structure, to the extent such rights subsist under applicable law and are not subject to prior contractual or other rights.");
    para("No part of the original dMRV framework or authored materials may be reproduced, adapted, distributed, published or used for commercial purposes without prior written permission from the relevant rights holder, except where permitted by law or an applicable written licence.");
    para("Third-party satellite data, basemaps, software libraries, platform services, trademarks and other materials remain subject to their respective owners' terms, licences and attribution requirements. Rights arising under employment, consultancy, service, funding or collaboration agreements remain subject to the applicable agreement and law.");
    para("For permissions or rights enquiries, contact the originator or relevant rights holder through an independently verified contact channel.");
    para("End of field report.","brand");
    const def={
      pageSize:"A4",pageOrientation:"landscape",pageMargins:[28,36,28,42],
      info:{title:"Sage Harvest dMRV SDE Field Audit Evidence Report",author:"Sage Harvest Agro",subject:ref},
      defaultStyle:{font:"Roboto",fontSize:8.1,color:INK,lineHeight:1.12},
      styles:{
        brand:{fontSize:8.8,bold:true,color:GREEN,margin:[0,1,0,4]},
        subtitle:{fontSize:10,bold:true,color:"#344054",margin:[0,0,0,10]},
        title:{fontSize:16,bold:true,color:GREEN,margin:[0,4,0,5]},
        finding:{fontSize:11,bold:true,color:"#B45309",margin:[0,2,0,5]},
        warning:{fontSize:8.5,bold:false,fillColor:"#FFF7E9",color:"#704B12",margin:[0,4,0,8],border:[true,true,true,true],borderColor:"#E4D2AA"},
        section:{fontSize:11,bold:true,color:GREEN,margin:[0,10,0,5]},
        subhead:{fontSize:9.5,bold:true,color:GREEN,margin:[0,4,0,4]},
        body:{fontSize:8.1,color:INK,margin:[0,1,0,5]},
        muted:{fontSize:8,color:MUTED,italics:true}
      },
      content:body,
      footer:(page,pages)=>({columns:[{text:"Report ref: "+ref,margin:[28,0,0,0],fontSize:7,color:MUTED},{text:"Page "+page+" of "+pages,alignment:"right",margin:[0,0,28,0],fontSize:7,color:MUTED}],margin:[0,12,0,0]})
    };
    return new Promise((resolve,reject)=>{try{window.pdfMake.createPdf(def).getBlob(blob=>blob?resolve(blob):reject(new Error("PDF renderer returned an empty file.")));}catch(e){reject(e);}});
  }
  window.sdePdfGenerate = async payload => {
    const blob=await generate(payload);
    const url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download="SageHarvest_SDE_"+safe(payload.field.field_code)+"_"+String(payload.run.id).slice(0,8)+".pdf";
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  };
})();
