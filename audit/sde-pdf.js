/* SDE Beta-style PDF report generator.
   Uses the Beta report's pdfMake document architecture and visual system, adapted to
   immutable, run-scoped SDE evidence. Beta-aligned candidate-event screening is shown as an indirect radar proxy, not field confirmation. */
(() => {
  const GREEN = "#1F5135", PALE = "#EAF0EB", INK = "#202939", MUTED = "#667085", GOLD = "#B99A52", IVORY = "#FBFAF5";
  const BRAND_LOGO_SVG = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 1244 453\" role=\"img\" aria-labelledby=\"title desc\"><title id=\"title\">Sage Harvest</title><desc id=\"desc\">Approved Sage Harvest wordmark artwork.</desc><path fill=\"#90975c\" fill-rule=\"evenodd\" d=\"M1008,306 995,317 986,335 986,350 994,367 1015,381 1065,394 1085,402 1092,411 1092,419 1085,428 1079,431 1052,434 1032,427 1009,406 984,426 1015,446 1046,453 1089,449 1116,435 1125,424 1130,408 1129,392 1122,379 1111,370 1096,363 1050,352 1032,345 1026,340 1023,329 1030,319 1038,315 1053,312 1067,313 1085,321 1101,341 1125,320 1102,304 1069,295 1036,296Z M686,297 664,295 642,302 630,313 618,333 601,300 579,300 579,450 626,450 626,363 631,339 637,328 652,318 659,318 670,323 681,338 704,338Z M887,295 872,298 854,306 843,314 828,331 820,347 816,363 818,396 826,415 837,429 863,446 892,453 910,453 931,449 958,436 967,428 975,414 956,406 935,429 918,435 903,435 886,428 875,417 865,392 919,397 948,391 964,382 975,370 981,351 979,336 971,321 947,303 916,295Z M935,326 940,336 941,353 937,365 927,376 909,382 885,381 864,376 865,359 870,342 877,330 888,319 900,314 915,314 926,318Z M170,257 168,450 230,449 231,365 303,365 304,450 365,450 366,257 307,258 306,322 303,342 233,341 231,336 232,257Z M1152,252 1151,300 1127,301 1127,316 1151,318 1151,450 1197,450 1197,318 1201,316 1243,317 1244,301 1198,300 1197,253Z M1103,172 1082,152 1065,141 1033,128 1010,124 983,124 954,129 926,139 902,152 880,172 872,183 864,201 862,214 906,188 947,174 973,170 1001,170 1027,176 981,180 941,191 896,213 859,239 828,269 805,298 779,340 741,415 710,350 672,350 718,450 758,449 788,380 817,324 851,275 878,248 884,246 912,252 949,252 992,243 1035,223 1075,192 1104,176Z M623,65 598,78 583,93 570,117 566,132 565,153 568,169 576,188 600,214 634,228 671,229 705,218 725,202 732,188 713,180 704,193 688,206 671,211 655,210 642,205 628,192 621,180 617,165 652,170 676,170 693,167 715,158 728,147 737,130 738,114 732,95 714,76 689,65 666,61 642,61Z M692,95 697,108 698,120 693,137 684,147 662,155 631,153 615,148 621,115 631,97 640,88 655,81 670,81 683,86Z M440,63 410,78 397,92 387,110 381,135 381,157 387,180 397,198 410,212 430,224 456,230 477,228 491,222 506,209 506,234 502,250 494,265 483,276 472,281 456,282 437,276 425,266 415,251 395,262 413,283 440,296 410,312 394,331 385,352 382,369 386,401 398,424 410,436 437,450 452,453 474,452 491,446 505,434 507,435 507,450 554,450 554,300 535,300 517,330 508,315 487,298 503,293 522,282 539,263 550,239 555,194 555,71 553,67 536,67 517,99 507,82 497,72 483,64 470,61Z M464,315 479,315 490,320 501,332 508,353 508,381 501,409 489,425 474,432 456,430 443,420 436,408 430,381 431,359 439,335 452,320Z M476,82 489,87 500,98 508,121 508,154 504,175 497,191 485,204 467,209 452,204 439,189 431,164 430,135 434,115 444,96 460,84Z M872,40 843,57 822,74 791,106 771,141 764,172 768,207 778,229 800,256 796,228 796,201 800,176 813,142 830,118 818,150 812,184 814,217 822,243 846,220 868,176 881,135 885,112 883,67Z M5,65 2,79 4,97 12,113 22,123 48,137 129,159 138,164 147,177 146,189 137,200 118,207 95,208 72,202 58,194 41,178 31,164 0,192 18,207 37,218 65,227 91,230 142,226 160,220 177,210 190,195 197,173 210,199 224,213 252,227 268,230 296,227 313,218 322,209 323,227 370,227 370,145 374,67 357,67 334,99 323,81 301,65 286,61 265,61 242,67 225,77 206,99 197,120 193,146 179,129 153,114 71,92 62,87 54,77 54,63 63,52 79,45 105,43 123,47 136,54 152,69 165,87 193,59 172,40 154,30 137,24 109,20 63,23 45,28 26,38 15,48Z M282,82 295,83 307,89 316,99 324,122 324,153 318,180 311,193 302,202 289,208 272,206 256,193 247,174 244,156 245,129 253,104 264,90Z M1091,17 1064,5 1027,0 1001,2 974,10 948,25 929,44 914,73 909,105 938,72 967,50 1000,34 1031,29 1004,43 974,63 948,88 933,110 963,110 999,99 1032,78 1047,63 1063,40 1078,25Z\"/></svg>\n";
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
  function pngData(value) {
    if(!value)return null;
    const bytes=value instanceof Uint8Array?value:new Uint8Array(value);
    let binary="";
    for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,Math.min(i+0x8000,bytes.length)));
    return "data:image/png;base64,"+btoa(binary);
  }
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
  async function buildEsriBoundaryMap(boundary) {
    const geometry=boundary?.geometry_geojson,type=geometry?.type;
    const polygons=type==="Polygon"?[geometry.coordinates]:type==="MultiPolygon"?geometry.coordinates:[];
    const validPosition=p=>Array.isArray(p)&&Number.isFinite(Number(p[0]))&&Number.isFinite(Number(p[1]))&&Math.abs(Number(p[1]))<=90&&Math.abs(Number(p[0]))<=180;
    const positions=polygons.flatMap(poly=>(Array.isArray(poly)?poly:[]).flatMap(ring=>Array.isArray(ring)?ring.filter(validPosition):[]));
    if(!polygons.length||positions.length<3)return {image:null,imageryLoaded:false,status:"Registered KML polygon geometry is unavailable; no basemap was generated."};
    const lons=positions.map(p=>Number(p[0])),lats=positions.map(p=>Number(p[1]));
    const west=Math.min(...lons),east=Math.max(...lons),south=Math.min(...lats),north=Math.max(...lats);
    if(!(east>west&&north>south))return {image:null,imageryLoaded:false,status:"Registered KML polygon has no plottable geographic extent."};
    const centre={lat:(south+north)/2,lon:(west+east)/2};
    const padLat=Math.max(0.0005,(north-south)*0.2),padLon=Math.max(0.0005,(east-west)*0.2);
    const bounds={west:west-padLon,east:east+padLon,south:Math.max(-84,south-padLat),north:Math.min(84,north+padLat)};
    const W=1500,H=940,top=42,bottom=105,left=38,right=38,usableW=W-left-right,usableH=H-top-bottom;
    const merc=(lat,lon,z)=>{const n=256*Math.pow(2,z),x=(lon+180)/360*n,rad=Math.max(-85.05112878,Math.min(85.05112878,lat))*Math.PI/180,y=(1-Math.asinh(Math.tan(rad))/Math.PI)/2*n;return{x,y};};
    let zoom=18;
    for(let z=19;z>=10;z--){const a=merc(bounds.north,bounds.west,z),b=merc(bounds.south,bounds.east,z);if(b.x-a.x<=usableW*.92&&b.y-a.y<=usableH*.92){zoom=z;break;}}
    const nw=merc(bounds.north,bounds.west,zoom),se=merc(bounds.south,bounds.east,zoom);
    const scale=Math.min(usableW/Math.max(1,se.x-nw.x),usableH/Math.max(1,se.y-nw.y));
    const usedW=(se.x-nw.x)*scale,usedH=(se.y-nw.y)*scale,ox=left+(usableW-usedW)/2,oy=top+(usableH-usedH)/2;
    const project=(lat,lon)=>{const p=merc(lat,lon,zoom);return{x:ox+(p.x-nw.x)*scale,y:oy+(p.y-nw.y)*scale};};
    const canvas=document.createElement("canvas");canvas.width=W;canvas.height=H;
    const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Canvas unavailable for SDE geospatial report map.");
    const drawGrid=()=>{ctx.fillStyle="#eef2ed";ctx.fillRect(0,0,W,H);ctx.strokeStyle="#cbd5cf";ctx.lineWidth=1;for(let x=left;x<W-right;x+=70){ctx.beginPath();ctx.moveTo(x,top);ctx.lineTo(x,H-bottom);ctx.stroke();}for(let y=top;y<H-bottom;y+=70){ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(W-right,y);ctx.stroke();}ctx.fillStyle="#344054";ctx.font="bold 22px Arial";ctx.fillText("Satellite basemap unavailable · registered boundary shown",left+20,top+42);};
    ctx.fillStyle="#f2f4f1";ctx.fillRect(0,0,W,H);
    let imageryLoaded=true;
    const minX=Math.floor(nw.x/256),maxX=Math.floor(se.x/256),minY=Math.floor(nw.y/256),maxY=Math.floor(se.y/256),tileCount=(maxX-minX+1)*(maxY-minY+1);
    if(tileCount>100)imageryLoaded=false;
    else {const jobs=[];for(let x=minX;x<=maxX;x++)for(let y=minY;y<=maxY;y++){jobs.push(new Promise(resolve=>{const img=new Image();img.crossOrigin="anonymous";const timer=setTimeout(()=>{imageryLoaded=false;resolve();},9000);img.onload=()=>{clearTimeout(timer);try{ctx.drawImage(img,ox+(x*256-nw.x)*scale,oy+(y*256-nw.y)*scale,256*scale,256*scale);}catch(e){imageryLoaded=false;}resolve();};img.onerror=()=>{clearTimeout(timer);imageryLoaded=false;resolve();};img.src="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/"+zoom+"/"+y+"/"+x;}));}await Promise.all(jobs);}
    if(!imageryLoaded)drawGrid();
    polygons.forEach(poly=>{ctx.beginPath();(Array.isArray(poly)?poly:[]).forEach(ring=>{const pts=(Array.isArray(ring)?ring:[]).filter(validPosition).map(p=>project(Number(p[1]),Number(p[0])));if(pts.length<3)return;pts.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();});ctx.fillStyle="rgba(227,179,78,0.22)";ctx.strokeStyle="#f2c14e";ctx.lineWidth=4;ctx.fill("evenodd");ctx.stroke();});
    const cp=project(centre.lat,centre.lon);ctx.beginPath();ctx.arc(cp.x,cp.y,10,0,Math.PI*2);ctx.fillStyle="#e5484d";ctx.fill();ctx.strokeStyle="#fff";ctx.lineWidth=3;ctx.stroke();
    ctx.fillStyle="#fff";ctx.font="bold 22px Arial";ctx.strokeStyle="#1f2937";ctx.lineWidth=4;ctx.strokeText("Map centre · reference only",cp.x+16,cp.y-15);ctx.fillText("Map centre · reference only",cp.x+16,cp.y-15);
    ctx.fillStyle="#1f2937";ctx.font="bold 20px Arial";ctx.fillText("N",W-82,top+38);ctx.beginPath();ctx.moveTo(W-72,top+50);ctx.lineTo(W-72,top+95);ctx.lineTo(W-84,top+77);ctx.moveTo(W-72,top+50);ctx.lineTo(W-60,top+77);ctx.strokeStyle="#1f2937";ctx.lineWidth=4;ctx.stroke();
    const mpp=Math.cos(centre.lat*Math.PI/180)*2*Math.PI*6378137/(256*Math.pow(2,zoom))/Math.max(.001,scale),scaleM=Math.max(10,Math.pow(10,Math.floor(Math.log10(Math.max(1,usableW*mpp*.22))))),scalePx=scaleM/mpp;
    ctx.fillStyle="#fff";ctx.fillRect(left+20,H-bottom+12,scalePx+24,48);ctx.strokeStyle="#1f2937";ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(left+32,H-bottom+35);ctx.lineTo(left+32+scalePx,H-bottom+35);ctx.stroke();ctx.font="bold 18px Arial";ctx.fillStyle="#1f2937";ctx.fillText(scaleM+" m",left+32,H-bottom+61);
    ctx.fillStyle="#fff";ctx.fillRect(W-700,H-bottom+5,660,72);ctx.fillStyle="#1f2937";ctx.font="bold 18px Arial";ctx.fillText("Legend",W-680,H-bottom+28);ctx.fillStyle="#f2c14e";ctx.fillRect(W-680,H-bottom+40,25,14);ctx.fillStyle="#1f2937";ctx.font="16px Arial";ctx.fillText("Registered KML extraction polygon",W-645,H-bottom+53);ctx.fillStyle="#e5484d";ctx.beginPath();ctx.arc(W-390,H-bottom+47,6,0,Math.PI*2);ctx.fill();ctx.fillStyle="#1f2937";ctx.fillText("Map centre · reference only",W-375,H-bottom+53);
    ctx.fillStyle="#1f2937";ctx.font="16px Arial";ctx.fillText("Basemap: Esri World Imagery · Coordinate reference: WGS84 (EPSG:4326)",left,H-17);
    let blob;try{blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));}catch(e){drawGrid();blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));imageryLoaded=false;}if(!blob){drawGrid();blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));imageryLoaded=false;}if(!blob)throw new Error("Could not encode SDE geospatial map image.");
    return {image:new Uint8Array(await blob.arrayBuffer()),imageryLoaded,zoom,centre,status:imageryLoaded?"Esri World Imagery tiles loaded.":"Satellite tiles unavailable; registered KML polygon shown on coordinate-grid fallback."};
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

  function vwcBand(value) {
    if(!Number.isFinite(value))return "No data";
    if(value<0.15)return "Dry / near-dry";
    if(value<=0.25)return "Intermediate moisture";
    if(value<=0.40)return "Very wet / potentially flooded";
    return "Heavily saturated / potentially waterlogged";
  }
  function vwcDrainageEvents(rows) {
    const ordered=(rows||[]).map(r=>({...r,date:dateOnly(r.observed_on||r.date),value:Number(r.value_m3_m3)}))
      .filter(r=>r.date!=="Not supplied"&&r.value_m3_m3!==null&&r.value_m3_m3!==undefined&&r.value_m3_m3!==""&&Number.isFinite(r.value)&&
        ["model_estimate","provisional_model_aligned"].includes(String(r.quality_flag||"").toLowerCase()))
      .sort((a,b)=>a.date.localeCompare(b.date));
    const events=[];
    for(let i=1;i<ordered.length;i++){
      const before=ordered[i-1],after=ordered[i];
      const gap=(Date.parse(after.date+"T00:00:00Z")-Date.parse(before.date+"T00:00:00Z"))/86400000;
      if(before.value>0.25&&after.value<0.15&&gap>0&&gap<=18){
        events.push({before,after,start:before.date,end:after.date,gapDays:gap});
      }
    }
    return events;
  }
  function vwcChartSvg(rows, historicalExtraction=null) {
    const W=1100,H=430,left=100,right=1060,top=58,bottom=330;
    const fieldRows=(rows||[]).map(r=>({...r,date:dateOnly(r.observed_on||r.date),value:Number(r.value_m3_m3)}))
      .filter(r=>r.date!=="Not supplied"&&r.value_m3_m3!==null&&r.value_m3_m3!==undefined&&r.value_m3_m3!==""&&Number.isFinite(r.value)&&
        ["model_estimate","provisional_model_aligned"].includes(String(r.quality_flag||"").toLowerCase()))
      .sort((a,b)=>a.date.localeCompare(b.date));
    const referenceRows=(historicalExtraction?.observations||[]).map(r=>({
      date:dateOnly(r.date),
      value:r.value_m3_m3===null||r.value_m3_m3===undefined||r.value_m3_m3===""?NaN:Number(r.value_m3_m3)
    })).filter(r=>r.date!=="Not supplied"&&Number.isFinite(r.value))
      .sort((a,b)=>a.date.localeCompare(b.date));
    const useReference=fieldRows.length===0&&referenceRows.length>0;
    const plotted=fieldRows.length?fieldRows:referenceRows;
    const minT=plotted.length?Date.parse(plotted[0].date+"T00:00:00Z"):0;
    const maxT=plotted.length?Date.parse(plotted[plotted.length-1].date+"T00:00:00Z"):1;
    const x=d=>left+(Date.parse(d+"T00:00:00Z")-minT)/(maxT-minT||1)*(right-left);
    const y=v=>bottom-(v/0.5)*(bottom-top);
    const bands=[
      {a:0,b:0.15,fill:"#F1F5F9",label:"Dry / near-dry <0.15"},
      {a:0.15,b:0.25,fill:"#E8F0E8",label:"Intermediate 0.15–0.25"},
      {a:0.25,b:0.40,fill:"#FCECCB",label:"Very wet 0.25–0.40"},
      {a:0.40,b:0.5,fill:"#F8D7DA",label:"Heavily saturated >0.40"}
    ];
    let svg="<rect width='"+W+"' height='"+H+"' fill='#fff'/><text x='"+(W/2)+"' y='28' text-anchor='middle' font-family='Arial' font-size='18' font-weight='700' fill='#172033'>Soil-moisture / VWC evidence · m³/m³</text>";
    bands.forEach(b=>{
      svg+="<rect x='"+left+"' y='"+y(b.b)+"' width='"+(right-left)+"' height='"+(y(b.a)-y(b.b))+"' fill='"+b.fill+"'/>";
      svg+="<text x='"+(left+8)+"' y='"+(y((b.a+b.b)/2)+4)+"' font-family='Arial' font-size='12' fill='#344054'>"+esc(b.label)+"</text>";
    });
    [0,0.1,0.2,0.3,0.4,0.5].forEach(v=>{
      svg+="<line x1='"+left+"' y1='"+y(v)+"' x2='"+right+"' y2='"+y(v)+"' stroke='#CBD5CE'/><text x='"+(left-12)+"' y='"+(y(v)+4)+"' text-anchor='end' font-family='Arial' font-size='11' fill='#344054'>"+v.toFixed(2)+"</text>";
    });
    if(plotted.length){
      let segment=[];
      const flush=()=>{if(segment.length>1)svg+="<polyline points='"+segment.map(r=>x(r.date).toFixed(1)+","+y(r.value).toFixed(1)).join(" ")+"' fill='none' stroke='"+(useReference?"#2367A5":"#176B57")+"' stroke-width='3'/>";segment=[];};
      plotted.forEach(r=>{if(segment.length&&(Date.parse(r.date+"T00:00:00Z")-Date.parse(segment[segment.length-1].date+"T00:00:00Z"))/86400000>18)flush();segment.push(r);});flush();
      plotted.forEach(r=>{svg+="<circle cx='"+x(r.date).toFixed(1)+"' cy='"+y(r.value).toFixed(1)+"' r='5' fill='"+(useReference?"#2367A5":"#176B57")+"'><title>"+esc(r.date+" · "+r.value.toFixed(4)+" m³/m³ · "+(useReference?"ERA5-Land model-derived reference":"Field-registered model-derived VWC"))+"</title></circle>";});
      const ticks=new Set([0,Math.floor((plotted.length-1)/2),plotted.length-1]);
      plotted.forEach((r,i)=>{if(ticks.has(i))svg+="<text x='"+x(r.date)+"' y='"+(bottom+22)+"' text-anchor='middle' font-family='Arial' font-size='11' fill='#344054'>"+esc(r.date)+"</text>";});
      if(useReference){
        svg+="<text x='"+left+"' y='48' font-family='Arial' font-size='13' font-weight='700' fill='#2367A5'>ERA5-Land historical soil-moisture reference · representative coordinate</text>";
        svg+="<text x='"+left+"' y='"+(H-42)+"' font-family='Arial' font-size='12' fill='#344054'>Field-registered VWC remains unavailable for this field code; this line is not field-measured VWC or a polygon average.</text>";
      } else {
        svg+="<text x='"+left+"' y='48' font-family='Arial' font-size='13' font-weight='700' fill='#176B57'>Field-registered model-derived VWC observations</text>";
      }
      svg+="<text x='"+(W/2)+"' y='"+(H-18)+"' text-anchor='middle' font-family='Arial' font-size='12' fill='#344054'>Actual observations only · gaps are not interpolated · m³/m³</text>";
    } else {
      svg+="<text x='"+(W/2)+"' y='"+(top+110)+"' text-anchor='middle' font-family='Arial' font-size='18' font-weight='700' fill='#667085'>NO MOISTURE SERIES AVAILABLE FOR THIS REPORT</text>";
      svg+="<text x='"+(W/2)+"' y='"+(top+140)+"' text-anchor='middle' font-family='Arial' font-size='13' fill='#667085'>Neither field-registered VWC observations nor linked historical ERA5-Land observations were found.</text>";
      svg+="<text x='"+(W/2)+"' y='"+(H-18)+"' text-anchor='middle' font-family='Arial' font-size='12' fill='#344054'>Agreed screening bands shown for reference only</text>";
    }
    return "<svg xmlns='http://www.w3.org/2000/svg' width='"+W+"' height='"+H+"' viewBox='0 0 "+W+" "+H+"'>"+svg+"</svg>";
  }

  function historicalSoilMoistureChartSvg(extraction) {
    const W=1100,H=430,left=100,right=1060,top=58,bottom=330;
    const valid=(extraction?.observations||[]).map(r=>({
      date:dateOnly(r.date),
      value:r.value_m3_m3===null||r.value_m3_m3===undefined||r.value_m3_m3===""?NaN:Number(r.value_m3_m3)
    })).filter(r=>r.date!=="Not supplied"&&Number.isFinite(r.value))
      .sort((a,b)=>a.date.localeCompare(b.date));
    const minT=valid.length?Date.parse(valid[0].date+"T00:00:00Z"):0;
    const maxT=valid.length?Date.parse(valid[valid.length-1].date+"T00:00:00Z"):1;
    const maxValue=Math.max(0.5,...valid.map(r=>r.value));
    const yMax=Math.ceil(maxValue*10)/10;
    const x=d=>left+(Date.parse(d+"T00:00:00Z")-minT)/(maxT-minT||1)*(right-left);
    const y=v=>bottom-(v/yMax)*(bottom-top);
    const bands=[
      {a:0,b:0.15,fill:"#F1F5F9",label:"Dry / near-dry <0.15"},
      {a:0.15,b:0.25,fill:"#E8F0E8",label:"Intermediate 0.15–0.25"},
      {a:0.25,b:0.40,fill:"#FCECCB",label:"Very wet 0.25–0.40"},
      {a:0.40,b:yMax,fill:"#F8D7DA",label:"Heavily saturated >0.40"}
    ];
    let svg="<rect width='"+W+"' height='"+H+"' fill='#fff'/><text x='"+(W/2)+"' y='26' text-anchor='middle' font-family='Arial' font-size='17' font-weight='700' fill='#172033'>ERA5-Land historical soil-moisture reference · representative coordinate</text>";
    bands.forEach(b=>{
      const upper=Math.min(b.b,yMax);
      if(upper>b.a)svg+="<rect x='"+left+"' y='"+y(upper)+"' width='"+(right-left)+"' height='"+(y(b.a)-y(upper))+"' fill='"+b.fill+"'/>";
      if(upper>b.a)svg+="<text x='"+(left+8)+"' y='"+(y((b.a+upper)/2)+4)+"' font-family='Arial' font-size='12' fill='#344054'>"+esc(b.label)+"</text>";
    });
    const tickStep=yMax<=0.5?0.1:0.2;
    for(let v=0;v<=yMax+0.0001;v+=tickStep){
      svg+="<line x1='"+left+"' y1='"+y(v)+"' x2='"+right+"' y2='"+y(v)+"' stroke='#CBD5CE'/><text x='"+(left-12)+"' y='"+(y(v)+4)+"' text-anchor='end' font-family='Arial' font-size='11' fill='#344054'>"+v.toFixed(2)+"</text>";
    }
    if(valid.length){
      let segment=[];
      const flush=()=>{if(segment.length>1)svg+="<polyline points='"+segment.map(r=>x(r.date).toFixed(1)+","+y(r.value).toFixed(1)).join(" ")+"' fill='none' stroke='#176B57' stroke-width='3'/>";segment=[];};
      valid.forEach(r=>{if(segment.length&&(Date.parse(r.date+"T00:00:00Z")-Date.parse(segment[segment.length-1].date+"T00:00:00Z"))/86400000>18)flush();segment.push(r);});
      flush();
      valid.forEach(r=>{svg+="<circle cx='"+x(r.date).toFixed(1)+"' cy='"+y(r.value).toFixed(1)+"' r='4' fill='#176B57'><title>"+esc(r.date+" · "+r.value.toFixed(4)+" m³/m³")+"</title></circle>";});
      const ticks=new Set([0,Math.floor((valid.length-1)/2),valid.length-1]);
      valid.forEach((r,i)=>{if(ticks.has(i))svg+="<text x='"+x(r.date)+"' y='"+(bottom+22)+"' text-anchor='middle' font-family='Arial' font-size='11' fill='#344054'>"+esc(r.date)+"</text>";});
      svg+="<text x='"+(W/2)+"' y='"+(H-18)+"' text-anchor='middle' font-family='Arial' font-size='12' fill='#344054'>Actual extracted daily observations only · no interpolation · m³/m³</text>";
    } else {
      svg+="<text x='"+(W/2)+"' y='"+(top+120)+"' text-anchor='middle' font-family='Arial' font-size='17' fill='#667085'>No valid historical soil-moisture observations in this extraction.</text>";
    }
    return "<svg xmlns='http://www.w3.org/2000/svg' width='"+W+"' height='"+H+"' viewBox='0 0 "+W+" "+H+"'>"+svg+"</svg>";
  }


  function parseEvidenceDate(value) {
    const text=String(value||"").trim();
    if(!text)return null;
    let m=text.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
    if(m){const d=new Date(Date.UTC(Number(m[1]),Number(m[2])-1,Number(m[3])));return Number.isFinite(d.getTime())?d.toISOString().slice(0,10):null;}
    m=text.match(/\b(\d{1,2})[\s/-]+([A-Za-z]{3,9})[\s,-]+(20\d{2})\b/);
    if(m){const d=new Date(m[2]+" "+m[1]+", "+m[3]);if(Number.isFinite(d.getTime()))return d.toISOString().slice(0,10);}
    m=text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);
    if(m){const d=new Date(Date.UTC(Number(m[3]),Number(m[2])-1,Number(m[1])));return Number.isFinite(d.getTime())?d.toISOString().slice(0,10):null;}
    return null;
  }
  function evidenceWindow(observations, anchorDate, beforeDays=7, afterDays=7) {
    const anchor=Date.parse(anchorDate+"T00:00:00Z");
    if(!Number.isFinite(anchor))return [];
    return (observations||[]).map(o=>({...o,date:dateOnly(o.date)}))
      .filter(o=>o.date!=="Not supplied"&&Number.isFinite(Date.parse(o.date+"T00:00:00Z")))
      .filter(o=>{const delta=(Date.parse(o.date+"T00:00:00Z")-anchor)/86400000;return delta>=-beforeDays&&delta<=afterDays;})
      .sort((a,b)=>a.date.localeCompare(b.date));
  }
  function boundaryReferencePoint(boundary) {
    const g=boundary?.geometry_geojson;if(!g)return null;
    const polys=g.type==="Polygon"?[g.coordinates]:g.type==="MultiPolygon"?g.coordinates:[];
    const pts=[];
    for(const poly of polys)for(const ring of (poly||[]))for(const p of (ring||[])){
      if(Array.isArray(p)&&Number.isFinite(Number(p[0]))&&Number.isFinite(Number(p[1])))pts.push(p);
    }
    if(!pts.length)return null;
    return {latitude:(Math.min(...pts.map(p=>Number(p[1])))+Math.max(...pts.map(p=>Number(p[1]))))/2,
      longitude:(Math.min(...pts.map(p=>Number(p[0])))+Math.max(...pts.map(p=>Number(p[0]))))/2};
  }
  function distanceKm(a,b) {
    if(!a||!b)return null;
    const rad=v=>v*Math.PI/180,lat1=rad(Number(a.latitude)),lat2=rad(Number(b.latitude));
    const dlat=lat2-lat1,dlon=rad(Number(b.longitude)-Number(a.longitude));
    const h=Math.sin(dlat/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin(dlon/2)**2;
    return 6371*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));
  }

  function uniqueMoistureSeries(extractions) {
    const seen=new Set(),result=[];
    for(const extraction of (extractions||[])){
      const observations=(extraction.observations||[]).filter(o=>o.value_m3_m3!==null&&o.value_m3_m3!==undefined&&o.value_m3_m3!==""&&Number.isFinite(Number(o.value_m3_m3)));
      if(!observations.length)continue;
      const signature=[
        extraction.variable||"",extraction.depth_interval||"",extraction.units||"",
        Number(extraction.latitude).toFixed(2),Number(extraction.longitude).toFixed(2),
        observations.map(o=>dateOnly(o.date)+"="+Number(o.value_m3_m3).toFixed(6)).join("|")
      ].join("::");
      if(seen.has(signature))continue;
      seen.add(signature);
      result.push({...extraction,observations});
    }
    return result;
  }

  async function generate({run,field,boundary,observations,sdeEvents=[],sdePhotos=[],rainfall=[],moistureExtractions=[],vwcObservations=[]}) {
    if(!window.pdfMake)throw new Error("PDF library did not load. Refresh the page and try again.");
    const generatedAt=new Date().toISOString(),summary=run.summary||{};
    const s1=observations.filter(o=>o.sensor==="S1"),s2=observations.filter(o=>o.sensor==="S2");
    const s1Rows=s1.map(o=>({date:dateOnly(o.acquired_at),vvDb:Number(o.vv_median_db),vhDb:Number(o.vh_median_db),vvMinusVhDb:Number(o.vv_median_db)-Number(o.vh_median_db),source:o}));
    const events=singleDrainageEvents(s1Rows);
    const classified=s1Rows.map(o=>({row:o,classification:classifyS1(o)}));
    const vwcEvents=vwcDrainageEvents(vwcObservations);
    const confirmedByS1=(sdeEvents||[]).map(e=>({event:e,match:events.find(candidate=>e.reported_sde_date>=candidate.start&&e.reported_sde_date<=candidate.end)||null}));
    const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(observations))).then(b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join(""));
    const ref="SH-dMRV-"+generatedAt.slice(0,10).replaceAll("-","")+"-"+safe(field.field_code||"FIELD")+"-"+String(run.id).slice(0,8).toUpperCase();
    const body=[];
    const section=x=>body.push({text:x,style:"section",keepWithNext:true});
    const para=(x,style="body")=>body.push({text:String(x??""),style,margin:[0,1,0,5]});
    const addTable=(h,r,size)=>body.push(table(h,r,size));
    body.push({
      columns:[
        {svg:BRAND_LOGO_SVG,width:158,margin:[0,0,12,0]},
        {width:"*",stack:[
          {text:"FIELD INTELLIGENCE · SATELLITE EVIDENCE",fontSize:8,bold:true,color:GREEN,characterSpacing:1.1,alignment:"right",margin:[0,2,0,5]},
          {text:"dMRV FIELD AUDIT REPORT",fontSize:19,bold:true,color:GREEN,alignment:"right",margin:[0,0,0,3]},
          {text:"Multi-sensor Satellite Evidence for Drainage Event Screening",fontSize:9,color:INK,alignment:"right"}
        ]}
      ],
      columnGap:12,margin:[0,0,0,9]
    });
    body.push({canvas:[{type:"line",x1:0,y1:0,x2:785,y2:0,lineWidth:2,lineColor:GOLD}],margin:[0,0,0,10]});
    body.push({text:"FIELD AUDIT EVIDENCE REPORT · "+field.field_code,style:"title"});
    para("dMRV CONCEPT & FRAMEWORK ORIGINATOR: RAJA VADLAMANI","brand");
    para("Intellectual property attribution: Original dMRV concept, framework, analytical methodology and report architecture attributed to Raja Vadlamani. See the Intellectual Property and Attribution Notice at the end of this report.");
    body.push({
      table:{widths:[92,"*",92,"*"],body:[
        [{text:"FARMER / GROWER",style:"metaLabel"},{text:"Not linked to production Field Master",style:"metaValue"},{text:"FIELD CODE",style:"metaLabel"},{text:String(field.field_code||"—"),style:"metaValue"}],
        [{text:"VILLAGE",style:"metaLabel"},{text:String(field.village||"Not recorded"),style:"metaValue"},{text:"DISTRICT",style:"metaLabel"},{text:String(field.district||"Not recorded"),style:"metaValue"}],
        [{text:"STATE",style:"metaLabel"},{text:String(field.state||"Not recorded"),style:"metaValue"},{text:"CROP",style:"metaLabel"},{text:String(field.crop||"Not recorded"),style:"metaValue"}],
        [{text:"HYBRID / VARIETY",style:"metaLabel"},{text:"Not recorded in SDE field register",style:"metaValue"},{text:"RECORD TYPE",style:"metaLabel"},{text:field.is_synthetic?"SYNTHETIC / DEMO":"SDE FIELD REGISTER",style:"metaValue"}]
      ]},
      layout:{hLineWidth:()=>0.5,vLineWidth:()=>0,hLineColor:()=>"#D9DFD8",paddingLeft:()=>6,paddingRight:()=>6,paddingTop:()=>5,paddingBottom:()=>5},
      margin:[0,5,0,8]
    });
    para("Grower identity status: The registered SDE field code did not return an exact field-code match in the production Field Master during this implementation check. Farmer name is therefore intentionally withheld rather than inferred. The village, district, state and crop above are the values currently stored in the SDE field register.","muted");
    para("Report reference: "+ref,"brand"); para("Generated: "+generatedAt+" UTC"); para("Observation-data SHA-256: "+hash);
    section("1. Executive summary and field identification");
    para("Finding: "+(events.length?events.length+" candidate single drainage transition(s) identified":"No candidate single drainage transition identified"),"finding");
    para("Scientific status: BETA-ALIGNED RADAR SCREENING ONLY · Not field confirmation.");
    para("A candidate transition is flagged when one actual acquisition matches a paired open-water-like or wet/saturated reference band and the next acquisition matches neither water-related band, within an observation gap of 18 days or less. The red chart band spans the two actual acquisition dates. It is not a confirmed drainage date, a continuous observation window, or proof of farmer action. Indicative bands are not locally calibrated.","warning");
    addTable(["FIELD REFERENCE","CROP","RUN ID"],[[field.field_code,field.crop,run.id]],7);
    addTable(["MONITORING PERIOD","BOUNDARY VERSION","BOUNDARY SHA-256"],[[(run.monitoring_start||"—")+" to "+(run.monitoring_end||"—"),boundary?.version_no??summary.boundary_version??"Not recorded",boundary?.source_sha256||summary.boundary_sha256||"Not recorded"]],6.5);
    addTable(["RUN STATUS","SENTINEL-1 OBSERVATIONS","SENTINEL-2 P5D COMPOSITES"],[[String(run.status||"unknown").toUpperCase(),s1.length,s2.length]],7);
    section("2. Geospatial field identification and observation footprint");
    const geospatialMap=await buildEsriBoundaryMap(boundary);
    if(geospatialMap.image)body.push({image:pngData(geospatialMap.image),fit:[760,430],alignment:"center",margin:[0,3,0,5]});
    else para(geospatialMap.status,"muted");
    para("Map overlay: the complete registered KML Polygon/MultiPolygon is shaded in gold, including interior rings. The red marker indicates the map centre derived from the polygon extent and is for visual reference only; it is not a surveyed point-on-surface or a cadastral boundary. Basemap: Esri World Imagery. If imagery tiles cannot be loaded, the report retains the registered boundary on a coordinate-grid fallback.");
    addTable(["Geospatial evidence","Recorded value"],[
      ["Geometry type",boundary?.geometry_geojson?.type||"Not retained"],["Boundary version",boundary?.version_no??"Not recorded"],
      ["Area",boundary?.area_m2?Number(boundary.area_m2).toLocaleString("en-IN")+" m²":"Not recorded"],["Vertices",boundary?.vertex_count??"Not recorded"],
      ["Original KML",boundary?.original_filename||"Not recorded"],["Boundary source SHA-256",boundary?.source_sha256||"Not recorded"],
      ["Location verification",field.location_verified_status||"UNABLE_TO_VERIFY"]
    ],7);
    section("3. Satellite observation evidence");
    para("Sentinel-1 · VV, VH and VV−VH backscatter","subhead");
    const s1Svg=lineChartSvg(s1Rows,["vvDb","vhDb","vvMinusVhDb"],["VV (dB)","VH (dB)","VV − VH (dB)"],"Sentinel-1 field backscatter · "+field.field_code,events);
    if(s1Svg)body.push({svg:s1Svg,fit:[760,455],alignment:"center",margin:[0,2,0,5]});else para("No Sentinel-1 acquisitions were saved in this run.");
    para("VV, VH and VV−VH are plotted at actual acquisition dates. Red shading marks each candidate detection interval between the preceding water-related acquisition and the next acquisition outside both water-related bands. Gaps are not interpolated; line segments are broken when the gap exceeds 18 days.");
    para("Sentinel-1 remains a radar screening stream. Its candidate interval is bounded by actual acquisition dates and is not a measured drainage timestamp.");
    section("3A. Soil-moisture evidence · field VWC and historical reference");
    const historicalExtractions=uniqueMoistureSeries(moistureExtractions);
    const primaryHistoricalExtraction=historicalExtractions.slice().sort((a,b)=>(b.observations||[]).length-(a.observations||[]).length)[0]||null;
    const vwcSvg=vwcChartSvg(vwcObservations,primaryHistoricalExtraction);
    body.push({svg:vwcSvg,fit:[760,300],alignment:"center",margin:[0,2,0,5]});
    para("The chart uses field-registered model-derived VWC only when an exact field mapping and eligible quality flags are present. Otherwise, it displays the linked ERA5-Land historical reference series. The two sources are not interchangeable; the reference series is not field-measured VWC, a polygon average or independent corroboration of Sentinel-1 model alignment.");
    para("Agreed screening bands: <0.15 m³/m³ dry / near-dry; 0.15–0.25 intermediate; >0.25–0.40 very wet / potentially flooded; >0.40 heavily saturated / potentially waterlogged. These are project screening bands, not universal or locally validated calibration thresholds.");
    section("3B. Moisture data source and spatial qualification");
    if(primaryHistoricalExtraction){
      const linkedEvent=(sdeEvents||[]).find(e=>e.id===primaryHistoricalExtraction.sde_event_id);
      para("Historical reference source: "+primaryHistoricalExtraction.provider+" · "+primaryHistoricalExtraction.product+" · "+primaryHistoricalExtraction.variable+" · depth "+primaryHistoricalExtraction.depth_interval+" · "+primaryHistoricalExtraction.units+" · event "+(linkedEvent?.event_ref||"reference unavailable"));
      para("Representative coordinate: "+primaryHistoricalExtraction.latitude+", "+primaryHistoricalExtraction.longitude+" · spatial support: "+primaryHistoricalExtraction.spatial_support+". The plotted series contains actual extracted observations only; gaps are not interpolated.");
      if(vwcObservations.length){
        body.push({svg:historicalSoilMoistureChartSvg(primaryHistoricalExtraction),fit:[760,270],alignment:"center",margin:[0,2,0,5]});
      }
      para("ERA5-Land is a gridded model-derived reference (7–28 cm mean where identified by the source variable). It is not field-measured VWC and is not a polygon-average estimate. Its use here is contextual, not an event-confirmation stream.");
    } else {
      para("No valid historical ERA5-Land observations are linked to this audit run. This is distinct from the separate field-registered VWC workspace status.");
    }
    if(vwcObservations.length){
      addTable(["Date","Model-derived VWC (m³/m³)","Band","Source / quality"],vwcObservations.map(o=>[dateOnly(o.observed_on||o.date),fmt(o.value_m3_m3),vwcBand(Number(o.value_m3_m3)),[o.source_label||o.source||"Not recorded",o.quality_flag||"Not recorded"].join(" · ")]),6);
    } else {
      para("No field-matched VWC observations are available for field "+field.field_code+". Unrelated WH-SYN-* synthetic series are excluded. The ERA5-Land reference shown above must not be described as field-registered VWC.");
    }
    para("VWC transition screening, when eligible field-matched observations become available, requires an actual earlier observation above 0.25 followed by an actual later observation below 0.15 within 18 days. No interpolation or field-measured status is implied.");
    section("3C. Sentinel-2 complementary optical evidence");
    const s2Svg=s2ChartSvg(s2);
    if(s2Svg)body.push({svg:s2Svg,fit:[760,400],alignment:"center",margin:[0,2,0,5]});else para("No Sentinel-2 composites were saved in this run.");
    para("Sentinel-2 values are five-day aggregation composites (P5D). Interval start and end dates are not individual scene acquisition timestamps. Provider sampleCount, noDataCount and geometryPixelCount are retained as separate fields and are not assumed to reconcile arithmetically.");
    const idx=["ndvi","ndmi","ndre","evi","savi"];
    addTable(["Observation interval (UTC)","NDVI mean","NDVI P50","NDMI mean","NDMI P50","NDRE mean","NDRE P50","EVI mean","EVI P50","SAVI mean","SAVI P50","Sample count","No-data count","Geometry pixels","Quality flags"],
      s2.map(o=>{const v=o.indices||{},pm=o.provider_metadata||{};return [dateOnly(o.aggregation_start)+" to "+dateOnly(o.aggregation_end),...idx.flatMap(k=>[fmt(v[k]?.mean),fmt(v[k]?.median)]),pm.sample_count??pm.sampleCount??"Not supplied",pm.no_data_count??pm.noDataCount??"Not supplied",pm.geometry_pixel_count??pm.geometryPixelCount??"Not supplied",(o.quality_flags||[]).join(", ")||"—"];}),5.2);
    section("3C. Sentinel-2 trend takeaways and relationship to candidate events");
    para("Sentinel-2 provides complementary optical context. Its P5D intervals are not individual acquisition dates and are not used to create, move or confirm the Sentinel-1 candidate event dates. Event-specific optical corroboration is reported only where an actual P5D interval overlaps the radar detection interval.");
    section("4. Integrated evidence synthesis · independent streams");
    para("The event decision is evaluated as an OR across qualifying evidence streams: a qualifying match in any one stream is sufficient for the platform's confirmed-event classification, and every supporting stream is named. Agreement across all streams is not required. A missing or unavailable stream is not a negative result.");
    const confirmedCount=confirmedByS1.filter(x=>x.match).length;
    const vwcConfirmedCount=vwcEvents.length;
    const photoCount=(sdePhotos||[]).length;
    const eventEvidenceRows=(sdeEvents||[]).map(e=>{
      const s1match=events.find(candidate=>e.reported_sde_date>=candidate.start&&e.reported_sde_date<=candidate.end);
      const vwcMatch=vwcEvents.find(candidate=>e.reported_sde_date>=candidate.start&&e.reported_sde_date<=candidate.end);
      const linked=(sdePhotos||[]).filter(p=>p.sde_event_id===e.id);
      const photoStatus=linked.length?linked.length+" photo(s) retained; timestamp/GPS and image content require separate review":"No photograph attached";
      const supports=[s1match?"Sentinel-1 screening criterion":null,vwcMatch?"Model-derived VWC criterion":null].filter(Boolean);
      return [e.event_ref,e.reported_sde_date,supports.join("; ")||"No qualifying stream match",s1match?"Matched": "No match",vwcMatch?"Matched": "Unavailable / no match",photoStatus,"Field validation not connected"];
    });
    if(eventEvidenceRows.length){
      addTable(["Registered event","Reported date","Qualifying support stream(s)","Sentinel-1","Model VWC","Photographic evidence","Field validation"],eventEvidenceRows,5.3);
      confirmedByS1.forEach(x=>{
        const vwcMatch=vwcEvents.find(candidate=>x.event.reported_sde_date>=candidate.start&&x.event.reported_sde_date<=candidate.end);
        const streams=[x.match?"Sentinel-1 screening criterion":null,vwcMatch?"Model-derived VWC criterion":null].filter(Boolean);
        if(streams.length)para("Event "+x.event.event_ref+": CONFIRMED EVENT classification under the agreed one-stream rule. Supporting stream(s): "+streams.join("; ")+". This is a platform evidence classification; Sentinel-1 and model-derived VWC remain indirect screening evidence and do not independently prove a physical drainage action.","finding");
        else para("Event "+x.event.event_ref+": NOT CONFIRMED FROM THE AVAILABLE STREAMS. This is not a finding that no drainage occurred; the available evidence did not meet a qualifying rule in the streams currently connected.","muted");
      });
    } else {
      para("No registered SDE event is linked to this field. Candidate Sentinel-1 and VWC transitions, if any, remain unassigned to a reported event; no event-level confirmation is issued.");
    }
    para("Sentinel-2 P5D observations are retained as complementary optical context and do not independently create or move event dates. Photographs are retained with their original metadata; capture time, visible timestamp, GPS and image content are reviewed separately. A photograph's presence alone is not a qualifying field-validation match. No structured field-validation record is currently connected.");
    para("Current connected-stream counts: "+events.length+" Sentinel-1 candidate transition(s); "+vwcEvents.length+" model-derived VWC wet-to-dry transition(s); "+photoCount+" photograph(s) retained; structured field-validation records unavailable.");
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
    section("7A. Field-reported Single Drainage Event and original photographs");
    const eventRows=(sdeEvents||[]).map(e=>[e.event_ref,e.reported_sde_date,e.photograph_status,e.source_record_reference||"Not supplied",dateOnly(e.registered_at)]);
    addTable(["Event reference","Reported SDE date","Photo status","Source reference","Registered"],eventRows,6);
    const photoRows=(sdePhotos||[]).map(p=>[p.original_filename,p.mime_type,String(p.file_size_bytes)+" bytes",p.sha256,p.capture_timestamp_exif||"Not present",p.visible_timestamp_text||"Not transcribed",p.uploaded_at||"Not recorded",p.metadata_extraction_status]);
    addTable(["Original filename","Type","File size","SHA-256","EXIF capture time (timezone not asserted)","Visible timestamp","Uploaded at","Metadata status"],photoRows,5.0);
    for(const photo of (sdePhotos||[]).filter(p=>p.image_data_uri)){
      para("Original evidence photograph · "+photo.original_filename,"subhead");
      body.push({image:photo.image_data_uri,fit:[340,230],alignment:"center",margin:[0,2,0,8]});
    }
    if((sdePhotos||[]).filter(p=>p.image_data_uri).length<(sdePhotos||[]).length)para("Some photographs are represented by their preserved metadata and SHA-256 only in this PDF; all original image files remain retained in the private evidence bucket.");
    para("Original photograph bytes are retained in private evidence storage. EXIF capture time and visible timestamp text are distinct metadata items; neither is treated as tamper-proof or independently verified. Upload time is not capture time.");
    section("7B. Historical soil-moisture reference context");
    if((moistureExtractions||[]).length){
      const validExtractions=(moistureExtractions||[]).filter(e=>(e.observations||[]).some(o=>o.value_m3_m3!==null&&o.value_m3_m3!==undefined&&o.value_m3_m3!==""&&Number.isFinite(Number(o.value_m3_m3))));
      const series=uniqueMoistureSeries(validExtractions);
      const provenanceRows=validExtractions.map(extraction=>{
        const linkedEvent=(sdeEvents||[]).find(e=>e.id===extraction.sde_event_id);
        return [linkedEvent?.event_ref||"Event reference unavailable",extraction.provider,extraction.product,extraction.variable,extraction.depth_interval,extraction.requested_start+" to "+extraction.requested_end,extraction.latitude+", "+extraction.longitude,(extraction.observations||[]).length,extraction.response_sha256||"Not recorded"];
      });
      if(provenanceRows.length)addTable(["Event","Provider","Product","Variable","Depth","Requested period","Coordinate","Rows","Response SHA-256"],provenanceRows,5.2);
      para("The extraction register preserves each saved retrieval record. Identical observation series are not re-plotted or re-tabulated; the canonical observation table below is shown once per distinct series.");
      for(const extraction of series){
        const rows=(extraction.observations||[]).map(o=>[o.date,o.value_m3_m3===null||o.value_m3_m3===undefined?"No data":Number(o.value_m3_m3).toFixed(4)]);
        addTable(["Date","ERA5-Land soil moisture (m³/m³)"],rows,6);
      }
    } else para("No historical soil-moisture archive extraction is linked to this audit run. The archive retrieval is available from the SDE event panel.");
    para("Scientific qualification: ERA5-Land soil moisture is a gridded model-derived reference at a representative coordinate rounded to 0.01° (approximately 0.1° native resolution). It is not in-field measured VWC or a polygon average. Rainfall is retrieved separately from ERA5 at its returned grid coordinate (approximately 0.25° native resolution). Neither dataset is field-measured or proof of ponding or drainage. The existing Sentinel-1 model-alignment workflow uses ERA5-Land soil moisture as a reference target; it is not independent corroborating measurement.");
    para("The field-registered VWC graph is a separate model-derived evidence stream. It remains unavailable until an exact field-code and season/boundary mapping is established in the VWC workspace. This does not mean historical soil-moisture data are absent: the ERA5-Land reference series is plotted separately above. No unrelated synthetic field series is transferred, and no substitute or synthetic VWC values are generated.");
    section("7C. Remote rainfall context");
    const archiveRainfallMap=new Map();
    (moistureExtractions||[]).forEach(extraction=>(extraction.observations||[]).forEach(o=>{
      const value=o.rainfall_mm===null||o.rainfall_mm===undefined||o.rainfall_mm===""?NaN:Number(o.rainfall_mm);
      if(!Number.isFinite(value))return;
      const event=(sdeEvents||[]).find(e=>e.id===extraction.sde_event_id)?.event_ref||"Event reference unavailable";
      const key=[event,o.date,value.toFixed(3)].join("|");
      if(!archiveRainfallMap.has(key))archiveRainfallMap.set(key,{
        event,date:o.date,value,provider:extraction.source_metadata?.rainfall?.provider||"Open-Meteo",
        product:extraction.source_metadata?.rainfall?.product||"Rainfall source not recorded",
        temporal:"Daily archive · Asia/Kolkata",spatial:extraction.source_metadata?.rainfall?.spatial_support||"Rainfall spatial support not recorded"
      });
    }));
    const archiveRainfall=[...archiveRainfallMap.values()];
    if(archiveRainfall.length){
      addTable(["SDE event","Observed date","Rainfall (mm/day)","Provider / product","Temporal support","Spatial support"],archiveRainfall.map(r=>[r.event,r.date,r.value===null||r.value===undefined?"No data":Number(r.value).toFixed(2),[r.provider,r.product].filter(Boolean).join(" · "),r.temporal,r.spatial]),4.8);
      para("Rainfall values are separately retrieved remote gridded ERA5 context (approximately 0.25° native resolution), not ERA5-Land soil moisture. They are not field-gauge measurements, standing-water observations or proof of drainage.");
    } else if((rainfall||[]).length){
      addTable(["Observed date","Rainfall (mm)","Provider / product","Temporal support","Spatial resolution"],rainfall.map(r=>[r.observed_on??(r.period_start+" to "+r.period_end),r.rainfall_mm===null?"No data":Number(r.rainfall_mm).toFixed(2),[r.provider,r.dataset_version,r.source_product_type].filter(Boolean).join(" · "),r.temporal_support||"Not recorded",r.spatial_resolution||"Not recorded"]),6);
      para("Rainfall values are remote gridded context, not a field-gauge measurement, standing-water observation or proof of drainage.");
    } else para("No rainfall observations are linked to this audit run. Retrieve the historical archive from the SDE event panel; soil moisture is sourced from ERA5-Land and precipitation separately from ERA5.");
    section("7D. Photograph-date-aligned environmental context · complementary evidence");
    const contextualEvents=(sdeEvents||[]).map(event=>{
      const linkedPhotos=(sdePhotos||[]).filter(photo=>photo.sde_event_id===event.id);
      const extraction=historicalExtractions.find(item=>item.sde_event_id===event.id&&item.variable==="soil_moisture_7_to_28cm_mean")||
        historicalExtractions.find(item=>item.sde_event_id===event.id&&String(item.variable||"").includes("soil_moisture"));
      const observationsForEvent=extraction?.observations||[];
      const rainForEvent=(observationsForEvent.length?observationsForEvent:rainfall||[]).map(o=>({
        date:o.date||o.observed_on||o.period_start,
        rainfall_mm:o.rainfall_mm
      }));
      if(!linkedPhotos.length){
        return {event,photo:null,anchorDate:event.reported_sde_date,anchorBasis:"Reported SDE date only; no photograph linked",extraction,window:evidenceWindow(observationsForEvent,event.reported_sde_date),rainWindow:evidenceWindow(rainForEvent,event.reported_sde_date)};
      }
      return linkedPhotos.map(photo=>{
        const exifDate=parseEvidenceDate(photo.capture_timestamp_exif);
        const visibleDate=parseEvidenceDate(photo.visible_timestamp_text);
        const anchorDate=exifDate||visibleDate||event.reported_sde_date;
        const anchorBasis=exifDate?"EXIF capture timestamp (date component; timezone not asserted)":visibleDate?"Transcribed visible timestamp (not independently authenticated)":"Reported SDE date; photograph capture date not established";
        const gps=Number.isFinite(Number(photo.gps_latitude))&&Number.isFinite(Number(photo.gps_longitude))?
          {latitude:Number(photo.gps_latitude),longitude:Number(photo.gps_longitude)}:null;
        const distance=distanceKm(gps,boundaryReferencePoint(boundary));
        return {event,photo,anchorDate,anchorBasis,extraction,window:evidenceWindow(observationsForEvent,anchorDate),rainWindow:evidenceWindow(rainForEvent,anchorDate),gps,distance};
      });
    }).flat();
    if(contextualEvents.length){
      para("This section aligns available environmental archive observations with a photograph timestamp where a usable date is recorded. If no independently usable photograph date exists, the reported SDE date is used only as a contextual anchor and is labelled accordingly. This is a complementary temporal comparison, not an event-detection rule or field confirmation.","muted");
      contextualEvents.forEach((item,index)=>{
        const title=item.photo?"Photograph "+(index+1)+" · "+item.photo.original_filename:"Event "+item.event.event_ref+" · no linked photograph";
        para(title,"subhead");
        addTable(["Reference item","Recorded information"],[
          ["SDE event / reported date",item.event.event_ref+" · "+dateOnly(item.event.reported_sde_date)],
          ["Context anchor date",item.anchorDate||"Unavailable"],
          ["Date basis",item.anchorBasis],
          ["Photo visible timestamp",item.photo?.visible_timestamp_text||"Not transcribed"],
          ["EXIF capture time",item.photo?.capture_timestamp_exif||"Not present"],
          ["Photograph GPS",item.gps?item.gps.latitude.toFixed(6)+", "+item.gps.longitude.toFixed(6):"Not available"],
          ["Distance to boundary bounding-box centre",Number.isFinite(item.distance)?item.distance.toFixed(2)+" km · review aid only; not a boundary-distance test":"Not calculable"],
          ["Moisture source",item.extraction?[item.extraction.provider,item.extraction.product,item.extraction.variable,item.extraction.depth_interval,item.extraction.units].filter(Boolean).join(" · "):"No event-linked soil-moisture extraction"],
          ["Moisture spatial support",item.extraction?.spatial_support||"Not recorded"]
        ],6.2);
        if(item.window.length){
          const rows=item.window.map(o=>{
            const v=o.value_m3_m3===null||o.value_m3_m3===undefined||o.value_m3_m3===""?NaN:Number(o.value_m3_m3);
            return [o.date,Number.isFinite(v)?v.toFixed(4):"No observation",Number.isFinite(v)?(v<0.15?"Below 0.15 · dry/near-dry screening band":v<=0.25?"0.15–0.25 · intermediate screening band":v<=0.40?"Above 0.25–0.40 · very-wet screening band":"Above 0.40 · heavily saturated screening band"):"Not classifiable",
              o.rainfall_mm===null||o.rainfall_mm===undefined||o.rainfall_mm===""||!Number.isFinite(Number(o.rainfall_mm))?"—":Number(o.rainfall_mm).toFixed(2)];
          });
          addTable(["Date","ERA5-Land soil moisture (m³/m³)","Project screening band","ERA5 rainfall (mm/day), if present"],rows,5.8);
        } else para("No valid soil-moisture observations were available within the ±7-day contextual window around "+(item.anchorDate||"the event date")+". No values have been interpolated or substituted.","muted");
        if(item.rainWindow.length&&!item.window.length){
          addTable(["Date","Rainfall (mm/day)"],item.rainWindow.map(o=>[o.date,o.rainfall_mm===null||o.rainfall_mm===undefined||o.rainfall_mm===""||!Number.isFinite(Number(o.rainfall_mm))?"—":Number(o.rainfall_mm).toFixed(2)]),6);
        }
        const values=item.window.map(o=>Number(o.value_m3_m3)).filter(Number.isFinite);
        if(values.length){
          const onDate=item.window.find(o=>o.date===item.anchorDate);
          const onValue=onDate&&Number.isFinite(Number(onDate.value_m3_m3))?Number(onDate.value_m3_m3):null;
          const below=values.filter(v=>v<0.15).length;
          para("Interpretation: "+(onValue===null?"No exact-date moisture observation is available.":("The archive value on the context date is "+onValue.toFixed(4)+" m³/m³"+(onValue<0.15?", below the project's 0.15 m³/m³ screening threshold.":", not below the project's 0.15 m³/m³ screening threshold.")))+" "+below+" of "+values.length+" available observations in the displayed window are below 0.15 m³/m³. This describes the gridded archive series at its representative coordinate; it does not establish a field-level wet-to-dry transition, standing-water disappearance, drainage timing or farmer action.","body");
        } else para("Interpretation: No quantitative moisture comparison can be made for this context window.","muted");
        if(Number.isFinite(item.distance))para("Location qualification: The photograph GPS is "+item.distance.toFixed(2)+" km from the registered polygon bounding-box centre. This is a coarse comparison only; it does not test whether the point falls inside the polygon. Review the original coordinates and field boundary before treating the photograph as field-matched.","warning");
      });
    } else {
      para("No registered event or linked photograph is available for photograph-date-aligned context in this run.","muted");
    }
    para("Evidence status: COMPLEMENTARY ENVIRONMENTAL CONTEXT ONLY. ERA5-Land soil moisture is a gridded model-derived reference (approximately 0.1° native resolution where applicable), not field-measured VWC or a polygon average. ERA5 rainfall is a separate gridded reference (approximately 0.25° native resolution). The series is not independent corroboration of the Sentinel-1 model-alignment workflow. A value below 0.15 m³/m³ is a project screening-band observation, not a validated drainage criterion. No interpolation, event reclassification or credit-eligibility inference is performed.","warning");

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
      "An event-level platform classification is not independent physical verification. Sentinel-1 and model-derived VWC are indirect screening streams; photographs require timestamp, location and content review; structured field validation is not connected. Methodology compliance and carbon-credit eligibility are not established by this report."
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
        muted:{fontSize:8,color:MUTED,italics:true},
        metaLabel:{fontSize:7,bold:true,color:GREEN,fillColor:"#EEF2ED",margin:[3,2,3,2]},
        metaValue:{fontSize:8,bold:true,color:INK,fillColor:IVORY,margin:[3,2,3,2]}
      },
      background:(currentPage,pageSize)=>({canvas:[{type:"rect",x:0,y:0,w:pageSize.width,h:pageSize.height,color:IVORY}]}),
      content:body,
      footer:(page,pages)=>({
        stack:[
          {canvas:[{type:"line",x1:28,y1:0,x2:813,y2:0,lineWidth:1,lineColor:GOLD}]},
          {columns:[
            {text:"SAGE HARVEST  ·  "+ref,margin:[28,5,0,0],fontSize:7,bold:true,color:GREEN},
            {text:"Confidential field evidence report",alignment:"center",margin:[0,5,0,0],fontSize:7,color:MUTED},
            {text:"Page "+page+" of "+pages,alignment:"right",margin:[0,5,28,0],fontSize:7,color:MUTED}
          ]}
        ],
        margin:[0,7,0,0]
      })
    };
    return new Promise((resolve,reject)=>{try{window.pdfMake.createPdf(def).getBlob(blob=>blob?resolve(blob):reject(new Error("PDF renderer returned an empty file.")));}catch(e){reject(e);}});
  }
  window.sdeEvidenceRules = Object.freeze({vwcBand,vwcDrainageEvents,classifyS1,singleDrainageEvents,vwcChartSvg,historicalSoilMoistureChartSvg,uniqueMoistureSeries,parseEvidenceDate,evidenceWindow,boundaryReferencePoint,distanceKm});
  window.sdePdfGenerate = async payload => {
    const blob=await generate(payload);
    const url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download="SageHarvest_SDE_"+safe(payload.field.field_code)+"_"+String(payload.run.id).slice(0,8)+".pdf";
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  };
})();
