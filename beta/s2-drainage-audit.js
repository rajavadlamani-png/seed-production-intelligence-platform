/* Sentinel-2 companion display for the unified Drainage Audit.
   Provider evidence is retained by drainage-audit-run; this module caches the normalized
   response only for current-page rendering. This intentionally mirrors beta/app.js runCropMonitorSentinel2():
   same Worker endpoint, full Polygon/MultiPolygon geometry + bbox, date window,
   P5D aggregation, cloud filter, resolution, percentiles and response schema.
   The normalized display cache remains in browser memory; the unified audit service retains the raw evidence snapshot. */
(function () {
  const WORKER = "https://seed-intelligence-eo.raja-vadlamani.workers.dev/api/sentinel2";
  const CRS84 = "http://www.opengis.net/def/crs/OGC/1.3/CRS84";
  const INDEX_KEYS = ["ndvi", "ndmi", "ndre", "evi", "savi"];
  const INDEX_LABELS = { ndvi: "NDVI", ndmi: "NDMI", ndre: "NDRE", evi: "EVI", savi: "SAVI" };
  window.s2DrainageAuditState = window.s2DrainageAuditState || { byFieldId: {}, loading: false };

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, ch => ({
      "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
    }[ch]));
  }
  function buildTrendChartSvg(result) {
    const rows=(result?.observations||[]).slice().sort((a,b)=>String(a.intervalFrom||a.date).localeCompare(String(b.intervalFrom||b.date)));
    const W=1000,H=630,pw=470,ph=190,gx=28,gy=24;
    const colors={ndvi:"#15803d",ndmi:"#0f766e",ndre:"#7c3aed",evi:"#2563eb",savi:"#b45309"};
    const charts=INDEX_KEYS.map((key,index)=>{
      const col=index%2,row=Math.floor(index/2),x0=22+col*(pw+gx),y0=12+row*(ph+gy);
      const values=rows.map(o=>({date:String(o.intervalFrom||o.date||"").slice(0,10),mean:o.indices?.[key]?.mean==null?NaN:Number(o.indices[key].mean),median:o.indices?.[key]?.median==null?NaN:Number(o.indices[key].median)}));
      const valid=values.flatMap(v=>[v.mean,v.median]).filter(Number.isFinite);
      if(!valid.length)return "";
      const min=Math.min(0,...valid),max=Math.max(...valid),pad=Math.max(.025,(max-min)*.16),lo=min-pad,hi=max+pad;
      const left=x0+48,right=x0+pw-14,top=y0+38,bottom=y0+ph-36;
      const minDate=Math.min(...values.map(v=>Date.parse(v.date+"T00:00:00Z")).filter(Number.isFinite));
      const maxDate=Math.max(...values.map(v=>Date.parse(v.date+"T00:00:00Z")).filter(Number.isFinite));
      const xp=i=>left+((Date.parse(values[i].date+"T00:00:00Z")-minDate)/(maxDate-minDate||1))*(right-left),yp=v=>bottom-((v-lo)/(hi-lo||1))*(bottom-top);
      const parts=[];let seg=[];
      values.forEach((v,i)=>{if(!Number.isFinite(v.mean)){if(seg.length)parts.push(seg);seg=[];return;}const prior=seg[seg.length-1];if(prior&&(Date.parse(v.date+"T00:00:00Z")-Date.parse(prior.date+"T00:00:00Z"))/86400000>10){parts.push(seg);seg=[];}seg.push({...v,i});});
      if(seg.length)parts.push(seg);
      const lines=parts.map(s=>s.length>1?'<polyline points="'+s.map(v=>xp(v.i).toFixed(1)+','+yp(v.mean).toFixed(1)).join(" ")+'" fill="none" stroke="'+colors[key]+'" stroke-width="2.8"/>':"").join("");
      const medians=parts.map(s=>{const a=s.filter(v=>Number.isFinite(v.median));return a.length>1?'<polyline points="'+a.map(v=>xp(v.i).toFixed(1)+','+yp(v.median).toFixed(1)).join(" ")+'" fill="none" stroke="'+colors[key]+'" stroke-width="1.8" stroke-dasharray="5 4" opacity=".65"/>':"";}).join("");
      const dots=values.map((v,i)=>Number.isFinite(v.mean)?'<circle cx="'+xp(i).toFixed(1)+'" cy="'+yp(v.mean).toFixed(1)+'" r="4" fill="'+colors[key]+'"><title>'+v.date+' · '+v.mean.toFixed(4)+'</title></circle>':"").join("");
      const grid=[0,1,2].map(i=>{const v=hi-(hi-lo)*i/2,y=yp(v);return '<line x1="'+left+'" y1="'+y.toFixed(1)+'" x2="'+right+'" y2="'+y.toFixed(1)+'" stroke="#94a3b8" opacity=".25"/><text x="'+(left-8)+'" y="'+(y+4).toFixed(1)+'" text-anchor="end" font-size="10" fill="#475569">'+v.toFixed(2)+'</text>';}).join("");
      const dates=values.map((v,i)=>'<text x="'+xp(i).toFixed(1)+'" y="'+(bottom+18)+'" text-anchor="middle" font-size="9" fill="#475569">'+v.date.slice(5)+'</text>').join("");
      return '<g><rect x="'+x0+'" y="'+y0+'" width="'+pw+'" height="'+ph+'" rx="10" fill="#ffffff" stroke="#dce5df"/><text x="'+(x0+12)+'" y="'+(y0+22)+'" font-size="14" font-weight="700" fill="#20352b">'+INDEX_LABELS[key]+' · mean / median</text>'+grid+lines+medians+dots+dates+'</g>';
    }).join("");
    return '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="630" viewBox="0 0 1000 630">'+charts+'</svg>';
  }
  window.s2DrainageAuditBuildChartSvg=buildTrendChartSvg;
  function renderObservations(result) {
    const target = document.getElementById("s2DrainageOutput");
    if (!target) return;
    const fmt = value => value == null ? "—" : Number(value).toFixed(4);
    const ordered = (result.observations || []).slice().sort((a,b) => String(a.intervalFrom || a.date).localeCompare(String(b.intervalFrom || b.date)));
    const chartW = 1000, chartH = 630, panelW = 470, panelH = 190, gapX = 28, gapY = 24;
    const chartColors = { ndvi:"#15803d", ndmi:"#0f766e", ndre:"#7c3aed", evi:"#2563eb", savi:"#b45309" };
    const charts = INDEX_KEYS.map((key, index) => {
      const col = index % 2, row = Math.floor(index / 2);
      const x0 = 22 + col * (panelW + gapX), y0 = 12 + row * (panelH + gapY);
      const vals = ordered.map(o => ({ date:String(o.intervalFrom || o.date || "").slice(0,10), mean:o.indices?.[key]?.mean==null?NaN:Number(o.indices[key].mean), median:o.indices?.[key]?.median==null?NaN:Number(o.indices[key].median) }));
      const valid = vals.filter(v => Number.isFinite(v.mean));
      if (!valid.length) return '<g><text x="' + (x0+10) + '" y="' + (y0+24) + '" font-size="16" font-weight="700">' + INDEX_LABELS[key] + '</text><text x="' + (x0+10) + '" y="' + (y0+52) + '" font-size="12" fill="currentColor">No valid statistics</text></g>';
      const all = vals.flatMap(v => [v.mean,v.median]).filter(Number.isFinite);
      const min = Math.min(0,...all), max = Math.max(...all), pad = Math.max(.025,(max-min)*.16);
      const lo = min-pad, hi = max+pad, left=x0+48, right=x0+panelW-14, top=y0+38, bottom=y0+panelH-36;
      const minDate = Math.min(...vals.map(v=>Date.parse(v.date+"T00:00:00Z")).filter(Number.isFinite));
      const maxDate = Math.max(...vals.map(v=>Date.parse(v.date+"T00:00:00Z")).filter(Number.isFinite));
      const xFor = i => left + ((Date.parse(vals[i].date+"T00:00:00Z")-minDate)/(maxDate-minDate||1))*(right-left);
      const yFor = v => bottom - ((v-lo)/(hi-lo || 1))*(bottom-top);
      const segments = [];
      let segment = [];
      vals.forEach((v,i) => {
        if (!Number.isFinite(v.mean)) { if(segment.length)segments.push(segment);segment=[];return; }
        const prior = segment[segment.length-1];
        const days = prior ? (Date.parse(v.date+"T00:00:00Z")-Date.parse(prior.date+"T00:00:00Z"))/86400000 : 0;
        if (prior && days > 10) { segments.push(segment);segment=[]; }
        segment.push({...v,index:i});
      });
      if(segment.length)segments.push(segment);
      const meanLine=segments.map(seg=>seg.length>1?'<polyline points="'+seg.map(v=>xFor(v.index).toFixed(1)+','+yFor(v.mean).toFixed(1)).join(" ")+'" fill="none" stroke="'+chartColors[key]+'" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>':"").join("");
      const medianLine=segments.map(seg=>seg.filter(v=>Number.isFinite(v.median)).length>1?'<polyline points="'+seg.filter(v=>Number.isFinite(v.median)).map(v=>xFor(v.index).toFixed(1)+','+yFor(v.median).toFixed(1)).join(" ")+'" fill="none" stroke="'+chartColors[key]+'" stroke-width="1.8" stroke-dasharray="5 4" opacity=".62"/>':"").join("");
      const points=vals.map((v,i)=>Number.isFinite(v.mean)?'<circle cx="'+xFor(i).toFixed(1)+'" cy="'+yFor(v.mean).toFixed(1)+'" r="4.2" fill="'+chartColors[key]+'"><title>'+INDEX_LABELS[key]+' mean '+v.mean.toFixed(4)+' · '+v.date+'</title></circle>':"").join("");
      const yGrid=[0,1,2].map(i=>{const val=hi-(hi-lo)*i/2,py=yFor(val);return '<line x1="'+left+'" y1="'+py.toFixed(1)+'" x2="'+right+'" y2="'+py.toFixed(1)+'" stroke="currentColor" opacity=".12"/><text x="'+(left-8)+'" y="'+(py+4).toFixed(1)+'" text-anchor="end" font-size="10" fill="currentColor">'+val.toFixed(2)+'</text>';}).join("");
      const ticks=vals.map((v,i)=>v.date?'<text x="'+xFor(i).toFixed(1)+'" y="'+(bottom+18)+'" text-anchor="middle" font-size="9" fill="currentColor">'+v.date.slice(5)+'</text>':"").join("");
      return '<g><rect x="'+x0+'" y="'+y0+'" width="'+panelW+'" height="'+panelH+'" rx="10" fill="var(--surface,#fff)" stroke="var(--line,#dce5df)"/><text x="'+(x0+12)+'" y="'+(y0+22)+'" font-size="14" font-weight="700" fill="currentColor">'+INDEX_LABELS[key]+' · interval mean / median</text>'+yGrid+meanLine+medianLine+points+ticks+'</g>';
    }).join("");
    const cards = ordered.map((row, i) => {
      const date = escapeHtml(row.intervalFrom || row.date) + " – " + escapeHtml(row.intervalTo || "");
      const rows = INDEX_KEYS.map(key => {
        const v = row.indices[key] || {};
        return "<tr><td><b>" + INDEX_LABELS[key] + "</b></td><td>" + fmt(v.mean) +
          "</td><td>" + fmt(v.median) + "</td><td>" + fmt(v.min) + "</td><td>" + fmt(v.max) +
          "</td><td>" + (v.sampleCount ?? "—") + "</td><td>" + (v.noDataCount ?? "—") + "</td></tr>";
      }).join("");
      const sample = Math.max(0, ...Object.values(row.indices).map(v => v.sampleCount || 0));
      const noData = Math.max(0, ...Object.values(row.indices).map(v => v.noDataCount || 0));
      return '<section class="satellite-interval-card"><div class="satellite-interval-head"><b>INTERVAL ' +
        (i + 1) + ' · ' + date + '</b><span>' + sample +
        ' sampled · ' + noData + ' no-data pixels per index</span></div><div class="table-wrap"><table><thead><tr><th>Index</th><th>Mean</th><th>Median</th><th>Min</th><th>Max</th><th>Sample</th><th>No-data</th></tr></thead><tbody>' +
        rows + '</tbody></table></div></section>';
    }).join("");
    target.innerHTML = '<section class="satellite-result-summary"><div class="satellite-result-title"><div><p class="eyebrow">SENTINEL-2 · OPTICAL OBSERVATIONS</p><h3>Vegetation-index trends</h3><p>Provider: ' +
      escapeHtml(result.provider || "not supplied") + ' · ' + escapeHtml(result.measuredAt || "provider measurement time not supplied") + (result.providerResponseTimestamp ? " · Worker response: " + escapeHtml(result.providerResponseTimestamp) : "") +
      '</p></div><span class="status-chip ok">Indices parsed</span></div><p class="satellite-readonly-note">Read-only provider statistics for the complete imported KML polygon. Not a crop-health diagnosis.</p>' +
      '<div class="satellite-summary-metrics"><div><small>Intervals returned</small><b>' + result.intervalCount +
      '</b></div><div><small>Indices found</small><b>' + result.indicesAvailable.length + ' / 5</b></div><div><small>Geometry pixels</small><b>' +
      (result.geometryPixelCount ?? "—") + '</b></div></div><p class="satellite-readonly-note">Geometry pixels, sampleCount and noDataCount are separate provider-reported fields; they are not assumed to reconcile arithmetically.</p>' +
      '<div class="s2-chart-wrap"><div class="s2-chart-heading"><b>Sentinel-2 index time series</b><span>Solid line: mean · dashed line: median (P50) · gaps are not interpolated</span></div><div class="s2-chart-scroll"><svg viewBox="0 0 '+chartW+' '+chartH+'" role="img" aria-label="Five Sentinel-2 vegetation index time series">'+charts+'</svg></div></div>' +
      '<div class="s2-interval-grid">' + cards + '</div><details><summary>View full Sentinel-2 provider response (JSON)</summary><pre class="satellite-json">' +
      escapeHtml(JSON.stringify(result.rawResponse, null, 2)) + '</pre></details></section>';
  }
  function status(message, error = false) {
    const node = document.getElementById("s2DrainageStatus");
    if (node) { node.textContent = message; node.classList.toggle("s1-error", error); }
  }
  function geometryCoordinates(geometry) {
    if (geometry?.type === "Feature") return geometryCoordinates(geometry.geometry);
    if (geometry?.type === "FeatureCollection") {
      if (geometry.features?.length !== 1) throw new Error("Expected one authoritative field geometry, not a FeatureCollection with multiple features.");
      return geometryCoordinates(geometry.features[0].geometry);
    }
    if (!["Polygon", "MultiPolygon"].includes(geometry?.type) || !Array.isArray(geometry.coordinates)) {
      throw new Error("The authoritative field boundary must be a GeoJSON Polygon or MultiPolygon.");
    }
    return geometry;
  }
  function bboxOf(geometry) {
    const pairs = [];
    const visit = value => {
      if (!Array.isArray(value)) return;
      if (value.length >= 2 && typeof value[0] === "number" && typeof value[1] === "number") pairs.push([value[0], value[1]]);
      else value.forEach(visit);
    };
    visit(geometry.coordinates);
    if (!pairs.length) throw new Error("The imported KML polygon has no usable coordinates.");
    const xs = pairs.map(p => p[0]), ys = pairs.map(p => p[1]);
    const bbox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    if (![...bbox].every(Number.isFinite) || bbox[0] >= bbox[2] || bbox[1] >= bbox[3]) throw new Error("The imported KML polygon does not define a valid bounding box.");
    return bbox;
  }
  function dateIsoStart(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) throw new Error("The Sentinel-1 date range is unavailable or invalid.");
    return new Date(value + "T00:00:00.000Z").toISOString();
  }
  function dateIsoEnd(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) throw new Error("The Sentinel-1 date range is unavailable or invalid.");
    return new Date(value + "T23:59:59.999Z").toISOString();
  }
  function statValue(stats, key) {
    if (!stats || typeof stats !== "object") return null;
    const value = stats[key];
    return value !== undefined && value !== null && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
  }
  function normalizeWorkerResponse(body, from, to, bbox) {
    // Exact response contract used by the working Field Application:
    // data.data.data[] -> interval + outputs.<index>.bands.B0.stats
    const intervals = body?.data?.data;
    if (!Array.isArray(intervals)) {
      throw new Error("Sentinel-2 Worker response did not contain the expected data.data.data interval array.");
    }
    const observations = intervals.map(item => {
      const interval = item?.interval || {};
      const dateFrom = String(interval.from || "").slice(0, 10);
      const dateTo = String(interval.to || "").slice(0, 10);
      const indices = {};
      for (const key of INDEX_KEYS) {
        const band = item?.outputs?.[key]?.bands?.B0;
        const stats = band?.stats || band || {};
        indices[key] = {
          mean: statValue(stats, "mean"),
          median: statValue(stats, "50.0") ?? statValue(stats?.percentiles, "50.0") ?? statValue(stats, "median"),
          min: statValue(stats, "min"),
          max: statValue(stats, "max"),
          sampleCount: statValue(stats, "sampleCount"),
          noDataCount: statValue(stats, "noDataCount")
        };
      }
      return { date: dateFrom, intervalFrom: interval.from || null, intervalTo: interval.to || null, indices };
    }).filter(row => row.date && row.date >= from && row.date <= to);
    const available = INDEX_KEYS.filter(key => observations.some(row => row.indices[key].mean !== null));
    if (!observations.length || !available.length) throw new Error("Sentinel-2 Worker returned no dated index statistics in the selected period.");
    return {
      worker: "seed-intelligence-eo",
      provider: body?.provider || null,
      status: body?.status || null,
      measuredAt: body?.measuredAt || null,
      providerResponseTimestamp: body?.timestamp || null,
      from, to, spatialScope: "full_kml_polygon",
      bbox, geometryPixelCount: body?.data?.geometryPixelCount ?? body?.geometryPixelCount ?? null,
      intervalCount: observations.length, indicesAvailable: available,
      observations, rawResponse: body,
      requestedAt: new Date().toISOString(),
      requestContract: "FIELD-APPLICATION-SENTINEL2-P5D-KML-POLYGON-1.0"
    };
  }

  async function load(reportRequest) {
    if (window.s2DrainageAuditState.loading) return;
    // s1BackscatterState is declared with top-level `let` in beta/s1-backscatter.js;
    // it is a global lexical binding, not a property on window.
    const state = window.s1BackscatterState || (typeof s1BackscatterState !== "undefined" ? s1BackscatterState : null);
    const selectedId = reportRequest?.field?.fieldId || state?.selectedIds?.[0];
    const suppliedField = reportRequest?.field || null;
    const stateField = state?.result?.fields?.find(f => String(f.fieldId) === String(selectedId));
    const field = suppliedField?.boundaryGeoJSON ? suppliedField : (stateField?.boundaryGeoJSON ? stateField : suppliedField || stateField);
    if (!field) { status("Sentinel-1 results for the selected field are not ready yet. Run Sentinel-1 once; Sentinel-2 will then load automatically.", true); return; }
    let geometry, bbox;
    try {
      geometry = geometryCoordinates(field.boundaryGeoJSON);
      bbox = bboxOf(geometry);
    } catch (error) { status(error?.message || "The authoritative imported KML polygon is unavailable.", true); return; }

    const from = reportRequest?.from || state?.result?.from || state?.from;
    const to = reportRequest?.to || state?.result?.to || state?.to;
    let fromIso, toIso;
    try {
      fromIso = dateIsoStart(from);
      toIso = dateIsoEnd(to);
      if (from > to) throw new Error("The selected date range is reversed.");
    } catch (error) { status(error?.message || "Invalid Sentinel-2 date range.", true); return; }

    const centerLat = (bbox[1] + bbox[3]) / 2;
    const resx = 10 / (111320 * Math.cos(centerLat * Math.PI / 180));
    const resy = 10 / 110574;
    const payload = {
      input: {
        bounds: { bbox, geometry, properties: { crs: CRS84 } },
        data: [{ type: "sentinel-2-l2a", dataFilter: { maxCloudCoverage: 20, mosaickingOrder: "leastCC" } }]
      },
      aggregation: {
        timeRange: { from: fromIso, to: toIso },
        aggregationInterval: { of: "P5D" },
        resx, resy
      },
      calculations: { default: { statistics: { default: { percentiles: { k: [10, 50, 90] } } } } },
      acquisition: {
        plotId: String(field.fieldNo || field.fieldId || "FIELD"),
        acquisitionId: null, acquisitionDateTime: null, requestedBbox: bbox
      },
      requestedAt: new Date().toISOString(),
      clientVersion: "SEED-PRODUCTION-MONITOR-EO-0.2"
    };

    const button = document.getElementById("s2Load");
    if (button && !reportRequest?.silent) button.disabled = true;
    window.s2DrainageAuditState.loading = true;
    if(!reportRequest?.silent) status("Requesting Sentinel-2 indices using the Field Application KML-polygon request…");
    try {
      const response = await fetch(WORKER, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify(payload)
      });
      const raw = await response.text();
      let body;
      try { body = raw ? JSON.parse(raw) : {}; }
      catch { throw new Error("Sentinel-2 Worker returned a non-JSON response (HTTP " + response.status + ")."); }
      if (!response.ok) throw new Error("Sentinel-2 Worker HTTP " + response.status + ": " + String(body?.error || body?.message || "Request failed"));
      const result = normalizeWorkerResponse(body, from, to, bbox);
      window.s2DrainageAuditState.byFieldId[String(field.fieldId)] = result;
      if(!reportRequest?.silent) {
        renderObservations(result);
        status("Sentinel-2 Worker returned " + response.status + " · " + (result.provider || "provider not supplied") +
          " · " + result.intervalCount + " intervals · " + result.indicesAvailable.length + "/5 indices · full KML polygon.");
      }
    } catch (error) {
      const failed = {
        worker: "seed-intelligence-eo", from, to, spatialScope: "full_kml_polygon",
        error: error?.message || "Sentinel-2 request failed", observations: []
      };
      window.s2DrainageAuditState.byFieldId[String(field.fieldId)] = failed;
      const target = document.getElementById("s2DrainageOutput"); if (target && !reportRequest?.silent) target.innerHTML = "";
      if(!reportRequest?.silent) status(failed.error, true);
      if(reportRequest?.silent) throw new Error(failed.error);
    } finally {
      window.s2DrainageAuditState.loading = false;
      if (button && !reportRequest?.silent) button.disabled = false;
    }
  }

  function fromStoredNormalized(normalized, rawResponse, bbox, metadata={}) {
    return {
      ...normalized, bbox, rawResponse:rawResponse||null,
      auditRunId:metadata.auditRunId||null,
      auditEvidenceId:metadata.auditEvidenceId||null,
      evidenceSha256:metadata.evidenceSha256||null,
      requestedAt:metadata.requestedAt||null,
      measuredAt:metadata.measuredAt||normalized?.measuredAt||null
    };
  }
  window.s2DrainageAuditEnsureForField = async (field,from,to) => {
    const key=String(field.fieldId);
    const cached=window.s2DrainageAuditState.byFieldId[key];
    if(cached && cached.auditRunId && Array.isArray(cached.observations) && cached.observations.length &&
       String(cached.from)===String(from) && String(cached.to)===String(to)) return cached;
    const state=window.s1BackscatterState || (typeof s1BackscatterState !== "undefined" ? s1BackscatterState : null);
    const liveField=state?.result?.fields?.find(f=>String(f.fieldId)===key);
    const source=liveField?.sentinel2Observations ? liveField : (liveField?.sentinel2ProviderResponse ? liveField : field);
    const sourceGeometry=source?.boundaryGeoJSON||field?.boundaryGeoJSON;
    const bbox=sourceGeometry?bboxOf(geometryCoordinates(sourceGeometry)):null;
    if(source?.sentinel2Observations?.observations?.length) {
      const result=fromStoredNormalized(source.sentinel2Observations,source.sentinel2ProviderResponse,bbox,{
        auditRunId:source.auditRunId||state?.result?.auditRunId,
        auditEvidenceId:source.auditEvidenceId,evidenceSha256:source.evidenceSha256,
        requestedAt:source.sentinel2RequestedAt,measuredAt:source.sentinel2MeasuredAt
      });
      window.s2DrainageAuditState.byFieldId[key]=result;
      return result;
    }
    const raw=source?.sentinel2ProviderResponse;
    if(raw && sourceGeometry) {
      const result=normalizeWorkerResponse(raw,from,to,bbox);
      result.auditRunId=source.auditRunId||state?.result?.auditRunId||null;
      result.auditEvidenceId=source.auditEvidenceId||null;
      result.evidenceSha256=source.evidenceSha256||null;
      result.requestedAt=source.sentinel2RequestedAt||null;
      result.measuredAt=source.sentinel2MeasuredAt||result.measuredAt;
      window.s2DrainageAuditState.byFieldId[key]=result;
      return result;
    }
    if(typeof supabaseClient!=="undefined" && supabaseClient && typeof activeCompanyId!=="undefined" && activeCompanyId) {
      let query=supabaseClient.from("drainage_audit_runs")
        .select("id,audit_run_id,date_from,date_to,status,boundary_geojson,sentinel2_provider,sentinel2_requested_at,sentinel2_measured_at,sentinel2_response,sentinel2_observations,evidence_sha256")
        .eq("company_id",activeCompanyId).eq("field_record_id",key)
        .eq("date_from",from).eq("date_to",to).order("created_at",{ascending:false}).limit(1);
      if(source?.auditRunId) query=query.eq("audit_run_id",source.auditRunId);
      const {data,error}=await query;
      if(error) throw new Error("Could not retrieve retained Sentinel-2 audit evidence: "+error.message);
      const row=data?.[0];
      const retainedGeometry=field?.boundaryGeoJSON||row?.boundary_geojson;
      if(row?.sentinel2_observations?.observations?.length && retainedGeometry) {
        const retainedBbox=bboxOf(geometryCoordinates(retainedGeometry));
        const result=fromStoredNormalized(row.sentinel2_observations,row.sentinel2_response?.response,retainedBbox,{
          auditRunId:row.audit_run_id,auditEvidenceId:row.id,evidenceSha256:row.evidence_sha256,
          requestedAt:row.sentinel2_requested_at,measuredAt:row.sentinel2_measured_at
        });
        window.s2DrainageAuditState.byFieldId[key]=result;
        return result;
      }
      if(row?.sentinel2_response?.response && retainedGeometry) {
        const retainedBbox=bboxOf(geometryCoordinates(retainedGeometry));
        const result=normalizeWorkerResponse(row.sentinel2_response.response,from,to,retainedBbox);
        result.auditRunId=row.audit_run_id;result.auditEvidenceId=row.id;
        result.evidenceSha256=row.evidence_sha256;result.requestedAt=row.sentinel2_requested_at;
        result.measuredAt=row.sentinel2_measured_at||result.measuredAt;
        window.s2DrainageAuditState.byFieldId[key]=result;
        return result;
      }
      if(row?.status==="partial") throw new Error("The retained audit run is partial and contains no usable Sentinel-2 response.");
    }
    throw new Error("No retained Sentinel-2 provider response could be matched to this field and date range. Run a new dual-sensor audit before generating the report.");
  };
  const originalMarkup = window.s1BackscatterPanelMarkup;
  if (typeof originalMarkup === "function") {
    window.s1BackscatterPanelMarkup = function () {
      let html = originalMarkup();
      const controls = '<div class="s1-s2-evidence-control"><p id="s2DrainageStatus" class="muted" aria-live="polite">Sentinel-2 loads automatically after Sentinel-1 completes for the selected field. Both evidence sets use the selected date range and the authoritative imported KML polygon.</p><div id="s2DrainageOutput"></div></div>';
      html = html.replace(/(<button[^>]*id="s1Run"[^>]*>[\s\S]*?<\/button>)/, '$1' + controls);
      return html;
    };
  }
  window.addEventListener("s1-backscatter-result-ready", () => {
    const state = window.s1BackscatterState || (typeof s1BackscatterState !== "undefined" ? s1BackscatterState : null);
    const field = state?.result?.fields?.find(f => String(f.fieldId) === String(state?.selectedIds?.[0]));
    if (!field) return;
    if (field.sentinel2ProviderResponse) {
      try {
        const geometry = geometryCoordinates(field.boundaryGeoJSON);
        const bbox = bboxOf(geometry);
        const result = normalizeWorkerResponse(field.sentinel2ProviderResponse, state.result.from, state.result.to, bbox);
        result.requestedAt = field.sentinel2RequestedAt || null;
        result.auditRunId = field.auditRunId || state.result.auditRunId || null;
        result.auditEvidenceId = field.auditEvidenceId || null;
        result.evidenceSha256 = field.evidenceSha256 || null;
        window.s2DrainageAuditState.byFieldId[String(field.fieldId)] = result;
        renderObservations(result);
        status("Unified audit run " + (result.auditRunId || "created") + " · fresh Sentinel-1 and Sentinel-2 requests retained · SHA-256 evidence recorded.");
      } catch (error) {
        window.s2DrainageAuditState.byFieldId[String(field.fieldId)] = {
          auditRunId: field.auditRunId || state.result.auditRunId || null,
          from: state.result.from, to: state.result.to,
          requestedAt: field.sentinel2RequestedAt || null,
          error: "The Sentinel-2 response was retained, but its interval/index payload could not be normalized: " + (error?.message || "Invalid response"),
          observations: []
        };
        status("Sentinel-2 response was retained by the audit service but could not be normalized for display. The report will disclose this limitation.", true);
      }
      return;
    }
    if (field.auditRunId) {
      const failure = field.sentinel2Error || "Sentinel-2 response was not included in the unified audit run.";
      window.s2DrainageAuditState.byFieldId[String(field.fieldId)] = {
        auditRunId: field.auditRunId, from: state.result.from, to: state.result.to,
        requestedAt: field.sentinel2RequestedAt || null, error: failure, observations: []
      };
      status("Sentinel-2 request failed in audit run " + field.auditRunId + ". The run is retained as partial evidence; no cached or second browser request will be substituted.", true);
      return;
    }
    load();
  });
})();
