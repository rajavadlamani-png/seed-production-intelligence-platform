// Sentinel-1 backscatter trend screening. Kept separate from the existing VWC/SDE logic.
let s1BackscatterState = {
  selectedIds: [], from: "", to: "", bufferM: 0, relativeOrbit: "", orbitDirection: "AUTO",
  loading: false, loadingSaved: false, loadRequestId: 0, savedKey: "", error: "", result: null, annotations: [], selectionTouched: false,
  annotationFieldId: "", annotationType: "planting", annotationDate: "", annotationNotes: "",
  showVV: true, showVH: true, showDifference: true, showValueLabels: true
};
// Expose the same state object to companion satellite modules.
window.s1BackscatterState = s1BackscatterState;

function s1BackscatterEscape(value) {
  return typeof rootVwcEscape === "function" ? rootVwcEscape(value) :
    String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
}
function s1BackscatterHasBoundary(record) {
  const registry = typeof liveFieldRecords !== "undefined" ? liveFieldRecords : [];
  const companyId = typeof activeCompanyId !== "undefined" ? activeCompanyId : null;
  const fieldNo = String(record?.fieldNo || "").trim();
  const liveField = (registry || []).find(field =>
    field.company_id === companyId && String(field.field_code || "").trim() === fieldNo
  );
  const boundary = liveField?.latestKmlBoundary;
  const hasKml = !!(boundary?.id && boundary?.boundary && boundary.measurement_method === "imported" &&
    boundary.source_file_path && boundary.source_file_sha256);
  if (hasKml) return true;
  return typeof s1AuditorGeoGeometry === "function" && s1AuditorGeoGeometry(record).valid === true;
}
function s1BackscatterFields() {
  const source = typeof scoped === "function" ? scoped() : (records || []);
  return (source || [])
    .filter(record => !!record?.id && !!record?.fieldNo && /paddy|rice/i.test(String(record.crop || "")))
    .map(record => ({ ...record, hasBoundary: s1BackscatterHasBoundary(record) }));
}
function s1BackscatterEnsureDefaults(fields) {
  const eligible = fields.filter(field => field.hasBoundary);
  const ids = eligible.map(f => String(f.id));
  const previousSelection = s1BackscatterState.selectedIds.join("|");
  s1BackscatterState.selectedIds = s1BackscatterState.selectedIds.filter(id => ids.includes(id)).slice(0, 1);
  if (!s1BackscatterState.selectedIds.length && eligible.length && !s1BackscatterState.selectionTouched) s1BackscatterState.selectedIds = [String(eligible[0].id)];
  if (previousSelection !== s1BackscatterState.selectedIds.join("|")) {
    s1BackscatterState.savedKey = "";
    s1BackscatterState.result = null;
    s1BackscatterState.annotations = [];
  }
  const first = eligible.find(f => String(f.id) === s1BackscatterState.selectedIds[0]);
  if (first && (!s1BackscatterState.from || !s1BackscatterState.to)) {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const start = new Date(today + "T00:00:00Z");
    start.setUTCDate(start.getUTCDate() - 180);
    s1BackscatterState.from = s1BackscatterState.from || start.toISOString().slice(0, 10);
    s1BackscatterState.to = s1BackscatterState.to || today;
  }
  if (first) s1BackscatterState.annotationFieldId = String(first.id);
  else s1BackscatterState.annotationFieldId = "";
  if (!s1BackscatterState.annotationDate) s1BackscatterState.annotationDate = s1BackscatterState.from;
}
function s1BackscatterFieldMarkup(fields) {
  return fields.map(field => {
    const id = String(field.id), checked = s1BackscatterState.selectedIds.includes(id);
    const disabled = field.hasBoundary ? "" : "disabled";
    const status = field.hasBoundary ? (s1BackscatterHasBoundary(field) ? "KML or GPS coordinate walk · extraction available" : "No valid field boundary") : "No valid KML or GPS coordinate walk · extraction unavailable";
    return '<label class="s1-field-choice"><input type="checkbox" data-s1-field="' + s1BackscatterEscape(id) + '" ' + (checked ? "checked" : "") + ' ' + disabled + '><span><b>' + s1BackscatterEscape(field.fieldNo) + '</b><small>' + status + '</small></span></label>';
  }).join("");
}
function s1BackscatterReferenceBands() {
  return [
    { key: "flooded", label: "Open / potentially flooded", vv: [-18, -15], vh: [-24, -21], color: "#2563eb" },
    { key: "dry", label: "Dry-like bare-soil signature", vv: [-16, -13], vh: [-22, -19], color: "#d97706" },
    { key: "wet", label: "Wet / potentially saturated soil", vv: [-12, -8], vh: [-18, -15], color: "#0f766e" },
    { key: "vegetated", label: "Vegetation-influenced rice signature", vv: [-10, -6], vh: [-16, -12], color: "#7c3aed" }
  ];
}
function s1BackscatterClassify(row) {
  const vv = Number(row.vvDb), vh = Number(row.vhDb);
  if (!Number.isFinite(vv) || !Number.isFinite(vh)) return [];
  return s1BackscatterReferenceBands().filter(b => vv >= b.vv[0] && vv <= b.vv[1] && vh >= b.vh[0] && vh <= b.vh[1]);
}
function s1BackscatterObservationClass(row) {
  const matches = s1BackscatterClassify(row);
  return matches.length === 1 ? matches[0] : null;
}
function s1BackscatterDryIntervals(observations) {
  const rows = observations.slice().sort((a,b) => a.date.localeCompare(b.date));
  const intervals = [];
  let run = [];
  const flush = () => {
    if (run.length >= 2) intervals.push(run.slice());
    run = [];
  };
  rows.forEach(row => {
    const isDry = s1BackscatterClassify(row).some(b => b.key === "dry");
    if (!isDry) { flush(); return; }
    if (run.length) {
      const gap = (Date.parse(row.date + "T00:00:00Z") - Date.parse(run[run.length-1].date + "T00:00:00Z")) / 86400000;
      if (gap > 18) flush();
    }
    run.push(row);
  });
  flush();
  return intervals;
}
function s1BackscatterSingleDrainageEvents(observations) {
  const rows = (observations || []).slice().sort((a,b) => a.date.localeCompare(b.date));
  const events = [];
  for (let i = 1; i < rows.length; i++) {
    const before = rows[i-1], after = rows[i];
    const beforeClass = s1BackscatterObservationClass(before);
    const afterClass = s1BackscatterObservationClass(after);
    const gapDays = (Date.parse(after.date + "T00:00:00Z") - Date.parse(before.date + "T00:00:00Z")) / 86400000;
    const valid = [before.vvDb,before.vhDb,after.vvDb,after.vhDb].every(v => Number.isFinite(Number(v)));
    // One observed transition is sufficient: a preceding open-water-like OR
    // wet/saturated signature is followed by an acquisition matching neither band.
    // A wet-to-unclassified transition is deliberately lower-confidence evidence.
    const beforeWaterLike = ["flooded","wet"].includes(beforeClass?.key);
    const afterWaterLike = ["flooded","wet"].includes(afterClass?.key);
    if (valid && beforeWaterLike && !afterWaterLike && gapDays > 0 && gapDays <= 18) {
      // The candidate detection interval is bounded by the two actual acquisitions.
      // It is not an estimated duration or a confirmed date of field activity.
      const start = before.date;
      const endDate = after.date;
      const signalBasis = beforeClass.key === "flooded" ? "Open-water-like signature exit" : "Wet/saturated signature exit";
      const confidence = beforeClass.key === "flooded" ? "Moderate screening signal" : "Low screening signal";
      events.push({
        before, after, start, end: endDate, gapDays, signalBasis, confidence,
        vvChange: Number(after.vvDb) - Number(before.vvDb),
        vhChange: Number(after.vhDb) - Number(before.vhDb),
        differenceChange: Number(after.vvMinusVhDb) - Number(before.vvMinusVhDb)
      });
    }
  }
  return events;
}
function s1BackscatterChartMarkup() {
  const result = s1BackscatterState.result;
  const fields = result?.fields || [];
  const observations = fields.flatMap(f => (f.observations || []).map(o => ({ ...o, fieldNo: f.fieldNo })));
  if (!observations.length) return '<div class="s1-empty s1-data-empty"><b>No Sentinel-1 acquisition data is loaded for this date range.</b><p>This is a data-availability message, not a dryness or drainage result. Set the start and end dates, then select <b>Extract Sentinel-1 data</b>. Satellite observations will be shown whether or not a signature is identified.</p></div>';
  const metrics = [
    { key: "vvDb", label: "VV (dB)", enabled: s1BackscatterState.showVV, dash: "" },
    { key: "vhDb", label: "VH (dB)", enabled: s1BackscatterState.showVH, dash: "7 4" },
    { key: "vvMinusVhDb", label: "VV − VH (dB)", enabled: s1BackscatterState.showDifference, dash: "2 4" }
  ].filter(m => m.enabled);
  if (!metrics.length) return '<div class="s1-empty">Turn on at least one backscatter series.</div>';
  const allDates = observations.map(o => Date.parse(o.date + "T00:00:00Z")).filter(Number.isFinite);
  const allValues = observations.flatMap(o => metrics.map(m => Number(o[m.key]))).filter(Number.isFinite);
  if (!allValues.length) return '<div class="s1-empty">No valid backscatter values are available for the selected series.</div>';
  const drainageEvents = fields.flatMap(field => s1BackscatterSingleDrainageEvents(field.observations || []).map(event => ({ ...event, fieldNo: field.fieldNo })));
  const minT = Math.min(...allDates), maxObservedT = Math.max(...allDates);
  const maxT = Math.max(maxObservedT, ...drainageEvents.map(event => Date.parse(event.end + "T00:00:00Z")));
  const tSpan = Math.max(1, maxT - minT);
  const rawMin = Math.min(...allValues), rawMax = Math.max(...allValues);
  const pad = Math.max(1.5, (rawMax - rawMin) * 0.12);
  const low = rawMin - pad, high = rawMax + pad;
  const W = 1000, H = 390, L = 72, R = 28, T = 42, B = 64;
  const x = date => L + ((Date.parse(date + "T00:00:00Z") - minT) / tSpan) * (W - L - R);
  const y = value => T + ((high - value) / (high - low || 1)) * (H - T - B);
  const colors = ["#2563eb", "#0f766e", "#b45309", "#7c3aed", "#be123c"];
  const fieldLines = fields.map((field, fieldIndex) => {
    const color = colors[fieldIndex % colors.length];
    const rows = (field.observations || []).slice().sort((a,b) => a.date.localeCompare(b.date));
    return metrics.map((metric, metricIndex) => {
      const segments = [];
      let current = [];
      rows.forEach(row => {
        const value = Number(row[metric.key]);
        if (!Number.isFinite(value)) return;
        if (current.length && (Date.parse(row.date + "T00:00:00Z") - Date.parse(current[current.length - 1].date + "T00:00:00Z")) / 86400000 > 18) {
          segments.push(current); current = [];
        }
        current.push(row);
      });
      if (current.length) segments.push(current);
      const polylines = segments.filter(s => s.length > 1).map(segment =>
        '<polyline points="' + segment.map(row => x(row.date).toFixed(1) + ',' + y(Number(row[metric.key])).toFixed(1)).join(" ") + '" fill="none" stroke="' + color + '" stroke-width="2.2" ' + (metric.dash ? 'stroke-dasharray="' + metric.dash + '"' : "") + ' stroke-linejoin="round" stroke-linecap="round"/>'
      ).join("");
      const markers = rows.filter(row => Number.isFinite(Number(row[metric.key]))).map(row => {
        const value = Number(row[metric.key]);
        const title = row.date + " · " + field.fieldNo + " · orbit " + row.relativeOrbit + " " + row.orbitDirection +
          " · VV " + Number(row.vvDb).toFixed(2) + " dB · VH " + Number(row.vhDb).toFixed(2) +
          " dB · VV−VH " + Number(row.vvMinusVhDb).toFixed(2) + " dB · " + row.pixelCount + " valid pixels";
        const pointX = x(row.date).toFixed(1), pointY = y(value).toFixed(1);
        const status = s1BackscatterObservationClass(row);
        const markerColor = status?.color || "#64748b";
        const dryHighlight = status?.key === "dry"
          ? '<circle cx="' + pointX + '" cy="' + pointY + '" r="10" fill="none" stroke="#dc2626" stroke-width="2.8" opacity=".98"><title>Candidate dry-like signal · highlighted for attention, not confirmed field dryness</title></circle>'
          : "";
        const valueLabel = s1BackscatterState.showValueLabels ? '<text x="' + pointX + '" y="' + (y(value) - 9 - metricIndex * 11).toFixed(1) + '" text-anchor="middle" font-size="10" font-weight="700" fill="' + color + '" stroke="Canvas" stroke-width="3" paint-order="stroke">' + value.toFixed(2) + '</text>' : "";
        return dryHighlight + '<circle cx="' + pointX + '" cy="' + pointY + '" r="4.5" fill="' + markerColor + '" stroke="Canvas" stroke-width="1.4"><title>' + s1BackscatterEscape(title + " · " + (status?.label || "No direct paired reference-band match")) + '</title></circle>' + valueLabel;
      }).join("");
      return polylines + markers;
    }).join("");
  }).join("");
  const drainageOverlay = drainageEvents.map(event => {
    const startX = Math.max(L, Math.min(W-R, x(event.start)));
    const endX = Math.max(L, Math.min(W-R, x(event.end)));
    if (endX <= startX) return "";
    return '<rect x="' + startX.toFixed(1) + '" y="' + T + '" width="' + (endX-startX).toFixed(1) + '" height="' + (H-T-B) + '" fill="#dc2626" opacity=".13"><title>Candidate drainage-transition detection interval bounded by actual acquisitions ' + s1BackscatterEscape(event.start + " to " + event.end) + '</title></rect><text x="' + (startX+4).toFixed(1) + '" y="' + (T+27) + '" font-size="10" font-weight="800" fill="#b91c1c">CANDIDATE TRANSITION · ' + s1BackscatterEscape(event.start.slice(5) + "–" + event.end.slice(5)) + '</text>';
  }).join("");
  const annotations = (s1BackscatterState.annotations || []).filter(a => a.event_date >= s1BackscatterState.from && a.event_date <= s1BackscatterState.to);
  const eventColors = { planting: "#15803d", drainage: "#d97706", harvest: "#7c3aed" };
  const annotationLines = annotations.map(a => {
    const px = x(a.event_date);
    const c = eventColors[a.event_type] || "#64748b";
    return '<line x1="' + px.toFixed(1) + '" y1="' + T + '" x2="' + px.toFixed(1) + '" y2="' + (H-B) + '" stroke="' + c + '" stroke-width="1.7" stroke-dasharray="5 4"><title>' + s1BackscatterEscape(a.event_type + " · " + a.field_no + " · " + a.event_date + (a.notes ? " · " + a.notes : "")) + '</title></line><text x="' + (px+4).toFixed(1) + '" y="' + (T+14).toFixed(1) + '" font-size="10" fill="' + c + '">' + s1BackscatterEscape(a.event_type + " " + a.field_no) + '</text>';
  }).join("");
  const yGrid = Array.from({length:5},(_,i)=>{
    const value = high - (high-low)*i/4, py = y(value);
    return '<line x1="' + L + '" y1="' + py.toFixed(1) + '" x2="' + (W-R) + '" y2="' + py.toFixed(1) + '" stroke="currentColor" opacity=".13"/><text x="' + (L-10) + '" y="' + (py+4).toFixed(1) + '" text-anchor="end" font-size="11" fill="currentColor">' + value.toFixed(1) + '</text>';
  }).join("");
  const dateTicks = Array.from({length:6},(_,i)=>{
    const time = minT + tSpan*i/5, d = new Date(time).toISOString().slice(0,10), px = L+(W-L-R)*i/5;
    return '<text x="' + px.toFixed(1) + '" y="' + (H-30) + '" text-anchor="middle" font-size="10" fill="currentColor">' + d.slice(5) + '</text>';
  }).join("");
  const fieldLegend = fields.map((f,i)=>'<span><i style="background:' + colors[i%colors.length] + '"></i>' + s1BackscatterEscape(f.fieldNo) + ' · orbit ' + f.orbit + ' ' + s1BackscatterEscape(f.orbitDirection) + '</span>').join("");
  const metricLegend = metrics.map(m=>'<span><i class="s1-line-swatch" style="' + (m.dash ? 'border-top-style:dashed;' : '') + '"></i>' + m.label + '</span>').join("");
  const statusLegend = s1BackscatterReferenceBands().map(b=>'<span><i style="background:' + b.color + '"></i>' + s1BackscatterEscape(b.label) + '</span>').join("") + '<span><i style="background:#64748b"></i>No direct match</span><span class="s1-dry-ring-legend"><i></i>Red circle = fixed-band dry-like point</span><span class="s1-event-window-legend"><i></i>Red shade = candidate transition interval between actual acquisitions</span>';
  return '<div class="s1-chart-scroll"><svg id="s1BackscatterChart" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Sentinel-1 backscatter observations at actual acquisition dates"><text x="' + (W/2) + '" y="18" text-anchor="middle" font-size="12" fill="currentColor">Sentinel-1 GRD · Gamma0 terrain-corrected · median backscatter (dB)</text>' + yGrid + drainageOverlay + annotationLines + fieldLines + '<line x1="' + L + '" y1="' + T + '" x2="' + L + '" y2="' + (H-B) + '" stroke="currentColor" opacity=".5"/><line x1="' + L + '" y1="' + (H-B) + '" x2="' + (W-R) + '" y2="' + (H-B) + '" stroke="currentColor" opacity=".5"/>' + dateTicks + '<text x="18" y="' + (H/2) + '" transform="rotate(-90 18 ' + (H/2) + ')" text-anchor="middle" font-size="11" fill="currentColor">Backscatter (dB)</text><text x="' + (W/2) + '" y="' + (H-7) + '" text-anchor="middle" font-size="11" fill="currentColor">Acquisition date · no daily interpolation</text></svg></div><div class="s1-legend">' + fieldLegend + metricLegend + statusLegend + '</div>';
}
function s1BackscatterInterpretationMarkup() {
  const bands = s1BackscatterReferenceBands();
  const fields = (s1BackscatterState.result?.fields || []).filter(field => (field.observations || []).length);
  if (!fields.length) return '<section class="s1-interpretation"><h3>Signature interpretation</h3><p>No acquisition observations are loaded for this date range. This does not mean the field is dry or wet; extract the satellite data first. Raw VV, VH and VV−VH observations remain available even when no signature is identified.</p></section>';
  const fmt = value => Number(value).toFixed(2);
  const summaries = fields.map(field => {
    const observations = (field.observations || []).slice().sort((a,b)=>a.date.localeCompare(b.date));
    const dryRuns = s1BackscatterDryIntervals(observations);
    const drainageEvents = s1BackscatterSingleDrainageEvents(observations);
    const latest = observations[observations.length-1];
    const latestClass = s1BackscatterObservationClass(latest);
    const dryCards = dryRuns.length ? dryRuns.map((run,index) => {
      const first = run[0], last = run[run.length-1];
      const firstIndex = observations.findIndex(o=>o.date===first.date);
      const prior = firstIndex > 0 ? observations[firstIndex-1] : null;
      const priorClass = prior ? s1BackscatterObservationClass(prior) : null;
      const gap = prior ? (Date.parse(first.date+"T00:00:00Z")-Date.parse(prior.date+"T00:00:00Z"))/86400000 : null;
      const transition = prior && priorClass?.key === "flooded" && gap <= 18;
      const bracket = prior ? 'Possible transition window: ' + prior.date + ' to ' + first.date + '.' : 'The start is only bounded by the first available dry-like acquisition.';
      const persistence = run.length + ' consecutive acquisitions, from ' + first.date + ' to ' + last.date + '.';
      const continuation = last.date === latest.date ? ' The pattern is present at the latest available acquisition.' : ' A later acquisition changed category; review the timeline for the end of this interval.';
      return '<div class="s1-period-card"><b>Candidate dry-like period ' + (index+1) + '</b><p>' + s1BackscatterEscape(persistence + continuation) + '</p><p>' + s1BackscatterEscape(bracket) + '</p>' +
        (transition ? '<p><b>Possible drainage-related transition:</b> the previous acquisition matched the open-water-like reference band and the following dry-like signature persisted. This is not confirmation of drainage.</p>' : '<p>No immediately preceding open-water-like observation was found to bracket a possible drainage transition.</p>') +
        '</div>';
    }).join("") : '<p class="s1-reference-caveat">No persistent dry-like interval was identified. A single matching acquisition is treated as an isolated observation, not a period.</p>';
    const drainageCards = drainageEvents.length ? drainageEvents.map((event,index) =>
      '<div class="s1-period-card s1-drainage-event-card"><b>Candidate drainage-transition signature ' + (index+1) + '</b>' +
      '<p><b>Detection interval (actual acquisition dates):</b> ' + s1BackscatterEscape(event.start + ' to ' + event.end) + '</p>' +
      '<p><b>Signal basis:</b> ' + s1BackscatterEscape(event.signalBasis) + ' · ' + s1BackscatterEscape(event.confidence) + '.</p>' +
      '<p>Previous acquisition ' + s1BackscatterEscape(event.before.date) + ' matched the ' + (s1BackscatterObservationClass(event.before)?.key === "flooded" ? "open-water-like" : "wet / potentially saturated") + ' reference band. Acquisition ' + s1BackscatterEscape(event.after.date) + ' no longer matched either water-related band (' + event.gapDays.toFixed(0) + '-day observation gap).</p>' +
      '<p>VV change: ' + (event.vvChange >= 0 ? '+' : '') + event.vvChange.toFixed(2) + ' dB · VH change: ' + (event.vhChange >= 0 ? '+' : '') + event.vhChange.toFixed(2) + ' dB · VV−VH change: ' + (event.differenceChange >= 0 ? '+' : '') + event.differenceChange.toFixed(2) + ' dB.</p>' +
      '<p><b>Interpretation:</b> one candidate transition consistent with recession of a water-related radar signature. It is not proof of the farmer physically opening a drain; crop growth, surface roughness and mixed pixels can also change backscatter.</p></div>'
    ).join("") : '<p class="s1-reference-caveat">No single drainage transition was flagged. This requires a preceding paired open-water-like or wet/saturated signature followed by an acquisition that matches neither band, within an 18-day interval. A wet-to-unclassified transition is lower-confidence. No event is inferred where that sequence is absent.</p>';
    const statusTimeline = observations.map((row,index) => {
      const status = s1BackscatterObservationClass(row);
      const color = status?.color || "#64748b";
      const label = status?.label || "No direct paired reference-band match";
      const previous = index ? Date.parse(observations[index-1].date+"T00:00:00Z") : null;
      const current = Date.parse(row.date+"T00:00:00Z");
      const next = index < observations.length-1 ? Date.parse(observations[index+1].date+"T00:00:00Z") : null;
      const left = previous === null ? 0 : Math.max(0, Math.min(50, (current-previous)/86400000/2));
      const right = next === null ? 0 : Math.max(0, Math.min(50, (next-current)/86400000/2));
      return '<div class="s1-timeline-point"><i style="background:' + color + '"></i><span>' + s1BackscatterEscape(row.date) + '</span><small>VV ' + fmt(row.vvDb) + ' · VH ' + fmt(row.vhDb) + ' dB · ' + s1BackscatterEscape(label) + '</small></div>';
    }).join("");
    const rows = observations.map(row => {
      const matches = s1BackscatterClassify(row);
      const label = matches.length === 1 ? matches[0].label : matches.length > 1 ? 'Overlapping: ' + matches.map(m=>m.label).join(' / ') : 'No direct paired reference-band match';
      const color = matches.length === 1 ? matches[0].color : "#64748b";
      return '<tr><td>' + s1BackscatterEscape(row.date) + '</td><td>' + fmt(row.vvDb) + '</td><td>' + fmt(row.vhDb) + '</td><td><span class="s1-status-label"><i style="background:' + color + '"></i>' + s1BackscatterEscape(label) + '</span></td></tr>';
    }).join("");
    return '<article class="s1-field-interpretation"><h4>' + s1BackscatterEscape(field.fieldNo) + '</h4><p><b>Latest acquisition:</b> ' + s1BackscatterEscape(latest.date) + ' · VV ' + fmt(latest.vvDb) + ' dB · VH ' + fmt(latest.vhDb) + ' dB · ' + s1BackscatterEscape(latestClass?.label || "No direct paired reference-band match") + '</p><h5>Field condition timeline (actual acquisition dates)</h5><div class="s1-status-timeline">' + statusTimeline + '</div><h5>Candidate drainage-transition signature screen</h5>' + drainageCards + '<h5>Persistent dry-like reference-band periods (separate legacy view)</h5>' + dryCards + '<details class="s1-record-details"><summary>View field reference comparisons · ' + observations.length + ' observations</summary><div class="s1-record-scroll"><table><thead><tr><th>Date</th><th>VV (dB)</th><th>VH (dB)</th><th>Reference comparison</th></tr></thead><tbody>' + rows + '</tbody></table></div></details></article>';
  }).join("");
  const referenceRows = bands.map(b=>'<tr><td><span class="s1-status-label"><i style="background:'+b.color+'"></i>'+s1BackscatterEscape(b.label)+'</span></td><td>'+b.vv[0]+' to '+b.vv[1]+'</td><td>'+b.vh[0]+' to '+b.vh[1]+'</td></tr>').join("");
  const hasDrainageOrDry = fields.some(field => s1BackscatterSingleDrainageEvents(field.observations || []).length || s1BackscatterDryIntervals(field.observations || []).length);
  const hasAnyReferenceMatch = fields.some(field => (field.observations || []).some(row => s1BackscatterObservationClass(row)));
  const overallNarration = hasDrainageOrDry ? '<div class="s1-signature-status is-detected"><b>Candidate dryness or drainage-related pattern identified</b><p>The acquisition sequence contains a pattern matching the screening rules. Review the event-specific dates, backscatter changes and confidence below. This is a radar screening result, not field confirmation.</p></div>' : hasAnyReferenceMatch ? '<div class="s1-signature-status is-detected"><b>Radar reference-band signature present; no dryness or drainage event flagged</b><p>One or more acquisitions match an indicative open-water-like, wet/saturated or vegetation-influenced reference band. However, the sequence does not meet the current rules for a persistent dry-like period or a candidate single drainage transition. The underlying satellite observations remain available below.</p></div>' : '<div class="s1-signature-status is-none"><b>No paired reference-band match or candidate dryness/drainage pattern identified</b><p>The Sentinel-1 acquisition data remain valid and are displayed in the graph and acquisition table. The current indicative screening ranges did not classify these observations into a paired reference band and did not identify a persistent dry-like period or candidate single drainage transition. This does not prove that the field remained wet or dry. Review VV, VH and VV−VH alongside field inspection, rainfall and crop-stage records.</p></div>';
  return '<section class="s1-interpretation" aria-label="Field-specific Sentinel-1 interpretation"><h3>Signature interpretation</h3>' + overallNarration + '<p>Two interpretations are shown separately. The candidate drainage-transition screen flags a change from a paired open-water-like or wet/saturated signature to a subsequent acquisition that matches neither; it does not require complete moisture depletion or persistence across two dry-like acquisitions. The legacy dry-like period view still requires two consecutive reference-band matches.</p>' + summaries + '<h4>Colour reference bands</h4><div class="s1-record-scroll"><table><thead><tr><th>Reference condition</th><th>VV (dB)</th><th>VH (dB)</th></tr></thead><tbody>' + referenceRows + '</tbody></table></div><p class="s1-reference-caveat"><b>Scientific limitation:</b> These are indicative screening ranges, not locally calibrated thresholds. A candidate drainage-transition signature means a paired open-water-like or wet/saturated radar signature was present on one acquisition and absent on the next; it is an indirect surface-water proxy, not direct observation of standing water or proof of a farmer&#39;s drainage activity. The red-shaded detection interval runs from the last acquisition matching a water-related reference band to the next acquisition outside both water-related bands. It is not a fixed-duration window or a confirmed date of field drainage. Crop phenology, surface roughness, incidence geometry and mixed pixels can produce similar changes.</p></section>';
}
function s1BackscatterTableMarkup() {
  const rows = (s1BackscatterState.result?.fields || []).flatMap(field =>
    (field.observations || []).map(row => ({ fieldNo: field.fieldNo, ...row }))
  ).sort((a,b)=>a.date.localeCompare(b.date) || a.fieldNo.localeCompare(b.fieldNo));
  if (!rows.length) return '<div class="s1-empty">No acquisition records are available in this date range yet. Extract Sentinel-1 data to populate the observation table.</div>';
  const body = rows.map(row => '<tr><td>' + s1BackscatterEscape(row.fieldNo) + '</td><td>' +
    s1BackscatterEscape(row.date) + '</td><td>' + s1BackscatterEscape(row.relativeOrbit) + '</td><td>' +
    s1BackscatterEscape(row.orbitDirection) + '</td><td>' + Number(row.vvDb).toFixed(2) + '</td><td>' +
    Number(row.vhDb).toFixed(2) + '</td><td>' + Number(row.vvMinusVhDb).toFixed(2) + '</td><td>' +
    s1BackscatterEscape(row.pixelCount) + '</td><td>' + s1BackscatterEscape(row.geometryPixelCount??"Not returned") + '</td><td>' + s1BackscatterEscape(row.validCoveragePct==null?"Not returned":Number(row.validCoveragePct).toFixed(2)+"%") + '</td></tr>').join("");
  return '<details class="s1-record-details"><summary>View acquisition records · ' + rows.length + ' rows</summary><div class="s1-record-scroll"><table><thead><tr><th>Field</th><th>Acquisition date</th><th>Relative orbit</th><th>Pass</th><th>VV dB</th><th>VH dB</th><th>VV−VH dB</th><th>Valid pixels</th><th>Geometry pixels</th><th>Coverage</th></tr></thead><tbody>' + body + '</tbody></table></div></details>';
}
function s1BackscatterPanelMarkup() {
  const fields = s1BackscatterFields();
  s1BackscatterEnsureDefaults(fields);
  const selected = fields.filter(f => s1BackscatterState.selectedIds.includes(String(f.id)));
  const annotationOptions = selected.map(f => '<option value="' + s1BackscatterEscape(f.id) + '" ' + (String(f.id) === s1BackscatterState.annotationFieldId ? "selected" : "") + '>' + s1BackscatterEscape(f.fieldNo) + '</option>').join("");
  const result = s1BackscatterState.result;
  const total = (result?.fields || []).reduce((n,f)=>n+(f.observations||[]).length,0);
  const errors = (result?.errors || []).map(e=>'<p class="s1-error">' + s1BackscatterEscape(e.fieldNo + ": " + e.error) + '</p>').join("");
  const annotationList = (s1BackscatterState.annotations || []).map(a=>'<div class="s1-annotation-row"><b>' + s1BackscatterEscape(a.event_type) + '</b><span>' + s1BackscatterEscape(a.field_no) + ' · ' + s1BackscatterEscape(a.event_date) + '</span><small>' + s1BackscatterEscape(a.notes || "") + '</small></div>').join("");
  return '<section class="panel s1-backscatter-panel" id="s1BackscatterPanel"><div class="panel-head"><div><p class="eyebrow">RADAR EVIDENCE · INDEPENDENT OF VWC</p><h2>Sentinel-1 Backscatter Trend Analysis</h2><p class="muted">Choose your own acquisition date range and extract Sentinel-1 VV, VH and VV−VH at actual satellite acquisition dates. Raw satellite observations are displayed independently of signature detection. A dryness or drainage interpretation is an additional screening layer—not a condition for displaying the data.</p><p><a class="outline" href="multisensor-drainage-pilot.html" target="_blank" rel="noopener">Open multi-sensor drainage pilot →</a></p></div></div>' +
    (fields.length ? '<div class="s1-controls-grid"><div class="s1-field-picker"><b>Select one field at a time</b><div class="s1-field-list">' + s1BackscatterFieldMarkup(fields) + '</div><small id="s1SelectedCount">' + s1BackscatterState.selectedIds.length + ' of 1 selected</small></div><div class="s1-control-column"><div class="s1-date-range-control"><label>Acquisition start date<input id="s1From" type="date" value="' + s1BackscatterEscape(s1BackscatterState.from) + '"></label><label>Acquisition end date<input id="s1To" type="date" value="' + s1BackscatterEscape(s1BackscatterState.to) + '"></label><small>Custom date range · maximum 365 days · results contain actual satellite acquisition dates only; no daily values are interpolated.</small></div><label>Full field polygon from KML or GPS walk · no centre-point buffer<input id="s1Buffer" type="hidden" value="0"></label><label>Relative orbit number · blank = most frequent<input id="s1Orbit" type="number" min="1" max="175" placeholder="Automatic" value="' + s1BackscatterEscape(s1BackscatterState.relativeOrbit) + '"></label><label>Pass direction<select id="s1Direction"><option value="AUTO" ' + (s1BackscatterState.orbitDirection==="AUTO"?"selected":"") + '>Automatic · most frequent</option><option value="ASCENDING" ' + (s1BackscatterState.orbitDirection==="ASCENDING"?"selected":"") + '>Ascending</option><option value="DESCENDING" ' + (s1BackscatterState.orbitDirection==="DESCENDING"?"selected":"") + '>Descending</option></select></label><button type="button" class="primary" id="s1Run" ' + (s1BackscatterState.loading||!selected.length?"disabled":"") + '>' + (s1BackscatterState.loading?"Extracting satellite data…":"Extract Sentinel-1 data →") + '</button></div></div>' : '<p class="s1-empty">No Paddy fields with a valid KML or GPS coordinate-walk boundary are available in this workspace.</p>') +
    (s1BackscatterState.error ? '<p class="s1-error" role="alert">' + s1BackscatterEscape(s1BackscatterState.error) + '</p>' : '') +
    (result ? '<div class="s1-result-summary"><b>' + total + ' Sentinel-1 acquisition observations available</b><span>Requested range: ' + s1BackscatterEscape(result.from) + ' to ' + s1BackscatterEscape(result.to) + ' · Full field polygon from KML or GPS walk</span><span>Processing: ' + s1BackscatterEscape(result.processingVersion) + '</span><span>Raw data display is independent of signature detection.</span></div>' : (selected.length ? '<div class="s1-data-guidance"><b>Define your acquisition period</b><p>Choose a start date and end date, then extract the selected field’s Sentinel-1 acquisitions. Sentinel-2 observations are retrieved in the same run.</p></div>' : '<div class="s1-data-guidance"><b>No valid field boundary</b><p>Satellite extraction requires either an uploaded KML polygon or a GPS coordinate walk with at least three valid perimeter points. Capture the GPS walk in the field app or upload a KML, then return here.</p></div>')) +
    '<div class="s1-metric-toggles"><label><input type="checkbox" data-s1-metric="showVV" ' + (s1BackscatterState.showVV?"checked":"") + '> VV (dB)</label><label><input type="checkbox" data-s1-metric="showVH" ' + (s1BackscatterState.showVH?"checked":"") + '> VH (dB)</label><label><input type="checkbox" data-s1-metric="showDifference" ' + (s1BackscatterState.showDifference?"checked":"") + '> VV − VH (dB)</label></div>' +
    '<div class="s1-value-label-toggle"><label><input type="checkbox" data-s1-value-labels="true" ' + (s1BackscatterState.showValueLabels ? "checked" : "") + '> Show numerical values on graph</label><small>Values are displayed in dB at each actual acquisition point.</small></div>' +
    s1BackscatterChartMarkup() + s1BackscatterInterpretationMarkup() + s1BackscatterTableMarkup() + errors +
    '<div class="s1-actions"><button type="button" class="outline" id="s1ExportCsv" ' + (total?"":"disabled") + '>Export CSV</button><button type="button" class="outline" id="s1ExportPng" ' + (total?"":"disabled") + '>Export chart PNG</button><button type="button" class="primary" id="s1AuditorSingleReport">Generate Word report for selected field (.docx)</button><button type="button" class="primary" id="s1AuditorSinglePdf">Generate PDF report for selected field (.pdf)</button><button type="button" class="primary" id="s1AuditorPdfs">Generate PDF reports for all fields (.pdf ZIP)</button><button type="button" class="primary" id="s1AuditorReports">Generate Word reports for all fields (.docx ZIP)</button></div><p id="s1AuditorStatus" class="muted" aria-live="polite">Reports use saved Sentinel-1 observations for every eligible paddy/rice field in the selected date range; report generation does not trigger a new satellite extraction.</p>' +
    '<div class="s1-annotation-panel"><h3>Field activity markers</h3><p class="muted">Add a planting, drainage or harvest date. These are user-entered annotations, not satellite-detected events.</p><div class="s1-annotation-form"><label>Field<select id="s1AnnotationField">' + annotationOptions + '</select></label><label>Event<select id="s1AnnotationType"><option value="planting">Planting</option><option value="drainage">Drainage</option><option value="harvest">Harvest</option></select></label><label>Date<input id="s1AnnotationDate" type="date" value="' + s1BackscatterEscape(s1BackscatterState.annotationDate) + '"></label><label>Notes<input id="s1AnnotationNotes" type="text" maxlength="300" placeholder="Optional context"></label><button type="button" class="outline" id="s1SaveAnnotation" ' + (selected.length?"":"disabled") + '>Save marker</button></div><div class="s1-annotation-list">' + (annotationList || '<small>No user-entered markers in this date range.</small>') + '</div></div>' +
    '<p class="root-vwc-muted">Default date window: last 180 days (approximately one crop season, editable). Sentinel-1 extraction uses the complete validated field polygon from KML or GPS walk (including all polygon parts and rings); the point-on-surface coordinate is retained only as a map reference. No circular buffer or centroid-based extraction is used. Orbit and pass are selected per field by the most frequent available combination unless specified. A gap longer than 18 days is shown as a line break; no values are interpolated.</p>' +
    '<p class="s1-screening-note">Screening view only. Red shading marks the interval between the last acquisition matching a water-related reference band and the next acquisition that no longer matches either water-related band. It is a candidate radar transition window, not a confirmed drainage date. Validate actual field activity using field inspection, water-management records, geotagged photographs and rainfall context.</p></section>';
}
async function s1BackscatterLoadAnnotations() {
  const ids = s1BackscatterState.selectedIds || [];
  if (!supabaseClient || !activeCompanyId || !ids.length) { s1BackscatterState.annotations = []; return; }
  const { data, error } = await supabaseClient.from("s1_backscatter_annotations")
    .select("id,field_record_id,field_no,event_type,event_date,notes,created_at")
    .eq("company_id", activeCompanyId).in("field_record_id", ids)
    .gte("event_date", s1BackscatterState.from).lte("event_date", s1BackscatterState.to)
    .order("event_date", { ascending: true });
  if (error) throw new Error("Could not load field activity markers: " + error.message);
  s1BackscatterState.annotations = data || [];
}
function s1BackscatterDownload(name, blob) {
  const url = URL.createObjectURL(blob), link = document.createElement("a");
  link.href = url; link.download = name; document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function s1BackscatterExportCsv() {
  const rows = (s1BackscatterState.result?.fields || []).flatMap(f => (f.observations || []).map(o => ({
    field_no: f.fieldNo, acquired_at: o.acquiredAt, relative_orbit: o.relativeOrbit,
    orbit_direction: o.orbitDirection, vv_db: o.vvDb, vh_db: o.vhDb,
    vv_minus_vh_db: o.vvMinusVhDb, pixel_count: o.pixelCount,
    buffer_m: 0, footprint_method: "full_field_boundary_polygon", geometry_pixel_count:o.geometryPixelCount, valid_coverage_pct:o.validCoveragePct,
    center_lat: f.center?.latitude, center_lon: f.center?.longitude,
    center_method: f.center?.method
  })));
  if (!rows.length) return;
  const keys = Object.keys(rows[0]);
  const csv = [keys.join(","), ...rows.map(row => keys.map(k => '"' + String(row[k] ?? "").replace(/"/g,'""') + '"').join(","))].join("\r\n");
  s1BackscatterDownload("sentinel1-backscatter-observations.csv", new Blob([csv], { type: "text/csv;charset=utf-8" }));
}
function s1BackscatterExportPng() {
  const svg = document.getElementById("s1BackscatterChart");
  if (!svg) return;
  const clone = svg.cloneNode(true);
  clone.setAttribute("width", "2000"); clone.setAttribute("height", "780");
  const source = new XMLSerializer().serializeToString(clone);
  const image = new Image();
  const url = URL.createObjectURL(new Blob([source], { type: "image/svg+xml;charset=utf-8" }));
  image.onload = () => {
    const canvas = document.createElement("canvas"); canvas.width = 2000; canvas.height = 780;
    const context = canvas.getContext("2d");
    if (context) {
      context.fillStyle = "#ffffff"; context.fillRect(0,0,canvas.width,canvas.height);
      context.drawImage(image,0,0,canvas.width,canvas.height);
      canvas.toBlob(blob => { if (blob) s1BackscatterDownload("sentinel1-backscatter-trend.png",blob); URL.revokeObjectURL(url); },"image/png");
    } else URL.revokeObjectURL(url);
  };
  image.onerror = () => URL.revokeObjectURL(url);
  image.src = url;
}
function s1BackscatterCurrentKey() {
  return [activeCompanyId || "", [...s1BackscatterState.selectedIds].sort().join(","), s1BackscatterState.from,
    s1BackscatterState.to, s1BackscatterState.bufferM, s1BackscatterState.relativeOrbit,
    s1BackscatterState.orbitDirection].join("|");
}
async function s1BackscatterLoadSaved(force = false) {
  const ids = s1BackscatterState.selectedIds || [];
  if (!supabaseClient || !activeCompanyId || !ids.length || !s1BackscatterState.from || !s1BackscatterState.to) return;
  const key = s1BackscatterCurrentKey();
  if (!force && (key === s1BackscatterState.savedKey || s1BackscatterState.loadingSaved)) return;
  s1BackscatterState.loadingSaved = true;
  const requestId = ++s1BackscatterState.loadRequestId;
  try {
    let query = supabaseClient.from("s1_backscatter_observations")
      .select("field_record_id,field_no,acquisition_id,acquired_at,relative_orbit,orbit_direction,vv_db,vh_db,vv_minus_vh_db,pixel_count,buffer_m,center_lat,center_lon,center_method,processing_version,source_metadata")
      .eq("company_id", activeCompanyId).in("field_record_id", ids)
      .gte("acquired_at", s1BackscatterState.from + "T00:00:00.000Z")
      .lte("acquired_at", s1BackscatterState.to + "T23:59:59.999Z")
      .eq("buffer_m", 0).eq("processing_version", "S1-GRD-GAMMA0-TERRAIN-MEDIAN-KML-POLYGON-1.0")
      .order("acquired_at", { ascending: true });
    if (s1BackscatterState.relativeOrbit) query = query.eq("relative_orbit", Number(s1BackscatterState.relativeOrbit));
    if (s1BackscatterState.orbitDirection !== "AUTO") query = query.eq("orbit_direction", s1BackscatterState.orbitDirection);
    const { data, error } = await query;
    if (error) throw new Error("Could not load saved backscatter observations: " + error.message);
    if (requestId !== s1BackscatterState.loadRequestId) return;
    const groups = new Map();
    (data || []).forEach(row => {
      const key = String(row.field_record_id);
      const list = groups.get(key) || [];
      list.push(row); groups.set(key, list);
    });
    const fields = [];
    groups.forEach((rows, fieldId) => {
      const pairs = new Map();
      rows.forEach(row => {
        const key = row.relative_orbit + "|" + row.orbit_direction;
        const pair = pairs.get(key) || { orbit: row.relative_orbit, direction: row.orbit_direction, rows: [] };
        pair.rows.push(row); pairs.set(key, pair);
      });
      const pair = [...pairs.values()].sort((a,b)=>b.rows.length-a.rows.length || a.orbit-b.orbit)[0];
      if (!pair) return;
      const sourceMeta = pair.rows[0].source_metadata || {};
      fields.push({
        fieldId, fieldNo: pair.rows[0].field_no, orbit: pair.orbit, orbitDirection: pair.direction,
        center: { latitude: Number(pair.rows[0].center_lat), longitude: Number(pair.rows[0].center_lon), method: pair.rows[0].center_method },
        bufferM: 0,
        boundaryGeoJSON: sourceMeta.boundary_geojson || null,
        boundary: {
          boundaryVersionId: sourceMeta.boundary_version_id,
          boundarySource: sourceMeta.boundary_source || (sourceMeta.source_reference === 'Captured GPS perimeter' ? 'GPS coordinate walk' : 'Uploaded KML'),
          fieldCode: sourceMeta.field_code,
          sourceReference: sourceMeta.source_reference,
          geometryType: sourceMeta.geometry_type,
          geometrySrid: sourceMeta.geometry_srid,
          areaM2: sourceMeta.geometry_area_m2,
          vertexCount: sourceMeta.geometry_vertex_count
        },
        rawRows: pair.rows,
        observations: pair.rows.map(row => ({
          acquisitionId: row.acquisition_id, date: String(row.acquired_at).slice(0,10), acquiredAt: row.acquired_at,
          relativeOrbit: Number(row.relative_orbit), orbitDirection: row.orbit_direction,
          vvDb: Number(row.vv_db), vhDb: Number(row.vh_db), vvMinusVhDb: Number(row.vv_minus_vh_db),
          pixelCount: Number(row.pixel_count),
          geometryPixelCount: row.source_metadata?.geometry_pixel_count==null?null:Number(row.source_metadata.geometry_pixel_count),
          validCoveragePct: row.source_metadata?.valid_coverage_pct==null?null:Number(row.source_metadata.valid_coverage_pct)
        }))
      });
    });
    s1BackscatterState.result = {
      ok: true, from: s1BackscatterState.from, to: s1BackscatterState.to,
      bufferM: 0, processingVersion: "S1-GRD-GAMMA0-TERRAIN-MEDIAN-KML-POLYGON-1.0",
      fields, errors: []
    };
    s1BackscatterState.savedKey = key;
    await s1BackscatterLoadAnnotations();
    window.dispatchEvent(new Event("s1-backscatter-result-ready"));
  } catch (error) {
    s1BackscatterState.error = error?.message || "Could not load saved backscatter data.";
  } finally {
    if (requestId === s1BackscatterState.loadRequestId) {
      s1BackscatterState.loadingSaved = false;
      if (typeof renderManager === "function") renderManager();
    }
  }
}

function s1AuditorDate(value) {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toISOString().replace("T"," ").replace(/\.\d{3}Z$/," UTC");
}
function s1AuditorFieldLabel(record) {
  return String(record?.fieldNo || record?.field_no || "Unnamed field").replace(/[^\w.-]+/g,"_");
}
function s1AuditorEscapeXml(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]));
}
function s1AuditorBuildChartSvg(field) {
  const rows=(field.observations||[]).slice().sort((a,b)=>a.date.localeCompare(b.date));
  if(!rows.length) return null;
  const metrics=[{key:"vvDb",label:"VV (dB)",color:"#2563eb"},{key:"vhDb",label:"VH (dB)",color:"#0f766e"},{key:"vvMinusVhDb",label:"VV − VH (dB)",color:"#b45309"}];
  const W=1100,H=650,left=95,right=35,top=62,panelH=160,gap=30;
  const dates=rows.map(r=>Date.parse(r.date+"T00:00:00Z")).filter(Number.isFinite);
  if(!dates.length)return null;
  const minT=Math.min(...dates),maxT=Math.max(...dates),span=Math.max(1,maxT-minT);
  const x=d=>left+(Date.parse(d+"T00:00:00Z")-minT)/span*(W-left-right);
  let body='<rect width="'+W+'" height="'+H+'" fill="#ffffff"/><text x="'+(W/2)+'" y="28" text-anchor="middle" font-family="Arial" font-size="18" font-weight="700" fill="#172033">Sentinel-1 field backscatter · '+s1AuditorEscapeXml(field.fieldNo)+'</text>';
  const events=s1BackscatterSingleDrainageEvents(rows);
  metrics.forEach((metric,index)=>{
    const y0=top+index*(panelH+gap), vals=rows.map(r=>Number(r[metric.key])).filter(Number.isFinite);
    if(!vals.length)return;
    const lo=Math.min(...vals),hi=Math.max(...vals),pad=Math.max(.8,(hi-lo)*.15),low=lo-pad,high=hi+pad;
    const y=v=>y0+((high-v)/(high-low||1))*panelH;
    body+='<text x="'+left+'" y="'+(y0-12)+'" font-family="Arial" font-size="15" font-weight="700" fill="'+metric.color+'">'+metric.label+'</text>';
    for(let t=0;t<5;t++){
      const value=high-(high-low)*t/4,py=y(value);
      body+='<line x1="'+left+'" y1="'+py+'" x2="'+(W-right)+'" y2="'+py+'" stroke="#d9dee7"/><text x="'+(left-12)+'" y="'+(py+4)+'" text-anchor="end" font-family="Arial" font-size="11" fill="#344054">'+value.toFixed(1)+'</text>';
    }
    events.forEach(event=>{
      const sx=Math.max(left,x(event.start)),ex=Math.min(W-right,x(event.end));
      if(ex>sx)body+='<rect x="'+sx+'" y="'+y0+'" width="'+(ex-sx)+'" height="'+panelH+'" fill="#dc2626" opacity=".12"/>';
    });
    let segment=[];
    const flush=()=>{if(segment.length>1)body+='<polyline points="'+segment.map(r=>x(r.date).toFixed(1)+','+y(Number(r[metric.key])).toFixed(1)).join(" ")+'" fill="none" stroke="'+metric.color+'" stroke-width="3" stroke-linejoin="round"/>';segment=[];};
    rows.forEach((r,i)=>{
      const v=Number(r[metric.key]);
      if(!Number.isFinite(v)){flush();return;}
      if(segment.length && (Date.parse(r.date+"T00:00:00Z")-Date.parse(segment[segment.length-1].date+"T00:00:00Z"))/86400000>18)flush();
      segment.push(r);
    });flush();
    rows.forEach(r=>{
      const v=Number(r[metric.key]);if(!Number.isFinite(v))return;
      body+='<circle cx="'+x(r.date).toFixed(1)+'" cy="'+y(v).toFixed(1)+'" r="4.5" fill="'+metric.color+'"><title>'+s1AuditorEscapeXml(r.date+" · "+metric.label+" "+v.toFixed(2))+'</title></circle>';
    });
    body+='<line x1="'+left+'" y1="'+(y0+panelH)+'" x2="'+(W-right)+'" y2="'+(y0+panelH)+'" stroke="#667085"/>';
    rows.forEach((r,i)=>{
      if(i===0||i===rows.length-1||i%Math.ceil(rows.length/7)===0){
        const px=x(r.date);
        body+='<text x="'+px+'" y="'+(y0+panelH+18)+'" text-anchor="middle" font-family="Arial" font-size="10" fill="#344054">'+s1AuditorEscapeXml(r.date)+'</text>';
      }
    });
    if(events.length)body+='<text x="'+(W-right-4)+'" y="'+(y0+14)+'" text-anchor="end" font-family="Arial" font-size="10" font-weight="700" fill="#b91c1c">Red shade: acquisition-bounded candidate transition interval</text>';
  });
  body+='<text x="'+(W/2)+'" y="'+(H-12)+'" text-anchor="middle" font-family="Arial" font-size="12" fill="#344054">Actual acquisition dates only · no daily interpolation</text>';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'" viewBox="0 0 '+W+' '+H+'">'+body+'</svg>';
}
async function s1AuditorSvgToPng(svg) {
  const url=URL.createObjectURL(new Blob([svg],{type:"image/svg+xml;charset=utf-8"}));
  try {
    const img=new Image();
    await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error("Could not render the report graph."));img.src=url;});
    const canvas=document.createElement("canvas");canvas.width=2200;canvas.height=1300;
    const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Canvas is unavailable for report graph rendering.");
    ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
    if(!blob)throw new Error("Could not encode the report graph as PNG.");
    return new Uint8Array(await blob.arrayBuffer());
  } finally { URL.revokeObjectURL(url); }
}
function s1AuditorParagraph(text, options={}) {
  const d=window.docx;
  return new d.Paragraph({spacing:{after:options.after??100},children:[new d.TextRun({text:String(text??""),bold:!!options.bold,size:options.size??20,color:options.color??"202939"})]});
}
function s1AuditorHeading(text,level=2) {
  const d=window.docx;
  return new d.Paragraph({heading:level===1?d.HeadingLevel.HEADING_1:level===2?d.HeadingLevel.HEADING_2:d.HeadingLevel.HEADING_3,spacing:{before:240,after:120},children:[new d.TextRun({text,bold:true})]});
}
function s1AuditorCell(text,header=false) {
  const d=window.docx;
  return new d.TableCell({
    shading:header?{fill:"E8EEF5"}:undefined,
    margins:{top:55,bottom:55,left:65,right:65},
    children:[new d.Paragraph({spacing:{after:0},children:[new d.TextRun({text:String(text??"—"),bold:header,size:header?14:13})]})]
  });
}
function s1AuditorTable(headers,rows) {
  const d=window.docx;
  const tableRows=[new d.TableRow({tableHeader:true,children:headers.map(h=>s1AuditorCell(h,true))})];
  rows.forEach(row=>tableRows.push(new d.TableRow({children:row.map(v=>s1AuditorCell(v,false))})));
  return new d.Table({rows:tableRows,width:{size:100,type:d.WidthType.PERCENTAGE},layout:d.TableLayoutType.AUTOFIT});
}
function s1AuditorInterpretation(field) {
  const rows=field.observations||[];
  if(!rows.length)return "No Sentinel-1 acquisition observations were found for this field within the selected date range and filters. This is a data-availability result, not evidence that the field was wet, dry or drained.";
  const events=s1BackscatterSingleDrainageEvents(rows),dry=s1BackscatterDryIntervals(rows);
  const matches=rows.filter(r=>s1BackscatterObservationClass(r));
  const unmatched=rows.length-matches.length;
  const latest=rows.slice().sort((a,b)=>a.date.localeCompare(b.date)).at(-1);
  let text="Loaded "+rows.length+" field-level acquisition observations. ";
  if(events.length)text+=events.length+" candidate single drainage transition(s) were flagged by the screening rule. ";
  else text+="No candidate single drainage transition was flagged. ";
  if(dry.length)text+=dry.length+" persistent dry-like reference-band interval(s) were identified. ";
  else text+="No persistent dry-like reference-band interval was identified. ";
  text+=matches.length+" observation(s) matched exactly one indicative paired reference band; "+unmatched+" did not match exactly one band. ";
  if(latest)text+="Latest acquisition: "+latest.date+" (VV "+Number(latest.vvDb).toFixed(2)+" dB; VH "+Number(latest.vhDb).toFixed(2)+" dB; VV−VH "+Number(latest.vvMinusVhDb).toFixed(2)+" dB). ";
  text+="These are screening interpretations using indicative, non-locally-calibrated reference ranges. They do not confirm physical drainage or soil moisture status.";
  return text;
}

function s1AuditorGeoGeometry(record) {
  const raw=Array.isArray(record?.boundaryPoints)?record.boundaryPoints:[];
  const points=raw.map(p=>({lat:Number(p?.lat),lon:Number(p?.lon),accuracy:p?.accuracy===null||p?.accuracy===undefined||p?.accuracy===""?null:Number(p.accuracy)}))
    .filter(p=>Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lon)&&Math.abs(p.lon)<=180);
  if(points.length>1&&Math.abs(points[0].lat-points[points.length-1].lat)<1e-9&&Math.abs(points[0].lon-points[points.length-1].lon)<1e-9)points.pop();
  const unique=new Set(points.map(p=>p.lat.toFixed(8)+","+p.lon.toFixed(8)));
  const enough=points.length>=3&&unique.size>=3;
  const meanLat=points.length?points.reduce((s,p)=>s+p.lat,0)/points.length:0;
  const xy=points.map(p=>({x:6371008.8*p.lon*Math.PI/180*Math.cos(meanLat*Math.PI/180),y:6371008.8*p.lat*Math.PI/180}));
  const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
  const on=(a,b,p)=>Math.abs(cross(a,b,p))<1e-7&&p.x>=Math.min(a.x,b.x)-1e-7&&p.x<=Math.max(a.x,b.x)+1e-7&&p.y>=Math.min(a.y,b.y)-1e-7&&p.y<=Math.max(a.y,b.y)+1e-7;
  const intersects=(a,b,c,d)=>{const x1=cross(a,b,c),x2=cross(a,b,d),x3=cross(c,d,a),x4=cross(c,d,b);return ((x1>0&&x2<0)||(x1<0&&x2>0))&&((x3>0&&x4<0)||(x3<0&&x4>0))||on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b);};
  let selfCross=false;
  if(enough&&points.length>=4)for(let i=0;i<xy.length&&!selfCross;i++)for(let j=i+1;j<xy.length;j++){
    if(j===i||j===(i+1)%xy.length||i===(j+1)%xy.length)continue;
    if(intersects(xy[i],xy[(i+1)%xy.length],xy[j],xy[(j+1)%xy.length])){selfCross=true;break;}
  }
  const validGeometry=enough&&!selfCross&&points.length===raw.length&&unique.size===points.length;
  let areaAcres=null,centroid=null;
  if(validGeometry){
    let twice=0,cx=0,cy=0;
    for(let i=0;i<xy.length;i++){const a=xy[i],b=xy[(i+1)%xy.length],v=a.x*b.y-b.x*a.y;twice+=v;cx+=(a.x+b.x)*v;cy+=(a.y+b.y)*v;}
    if(Math.abs(twice)>1e-5){areaAcres=Math.abs(twice/2)/4046.8564224;centroid={lat:(cy/(3*twice))/6371008.8*180/Math.PI,lon:(cx/(3*twice))/(6371008.8*Math.cos(meanLat*Math.PI/180))*180/Math.PI};}
  }
  return {points,valid:validGeometry,usable:enough,selfCross,areaAcres,centroid,rawCount:raw.length,validCount:points.length,
    accuracyValues:points.map(p=>p.accuracy).filter(v=>Number.isFinite(v)&&v>=0)};
}
function s1AuditorPointInPolygon(point,points) {
  let inside=false;
  for(let i=0,j=points.length-1;i<points.length;j=i++){
    const a=points[i],b=points[j];
    if(((a.lat>point.lat)!==(b.lat>point.lat))&&(point.lon<(b.lon-a.lon)*(point.lat-a.lat)/(b.lat-a.lat)+a.lon))inside=!inside;
  }
  return inside;
}
function s1AuditorDistanceToSegmentM(point,a,b) {
  const lat0=point.lat*Math.PI/180,scaleX=111320*Math.cos(lat0),scaleY=110574;
  const px=(point.lon-a.lon)*scaleX,py=(point.lat-a.lat)*scaleY,bx=(b.lon-a.lon)*scaleX,by=(b.lat-a.lat)*scaleY;
  const t=Math.max(0,Math.min(1,(px*bx+py*by)/(bx*bx+by*by||1)));
  return Math.hypot(px-t*bx,py-t*by);
}
async function s1AuditorBuildGeospatialMap(record,field) {
  const geo=s1AuditorGeoGeometry(record);
  const firstRow=(field?.rawRows||[]).find(r=>r?.source_metadata?.boundary_geojson);
  const meta=firstRow?.source_metadata||{};
  const boundaryGeoJSON=field?.boundaryGeoJSON||meta.boundary_geojson||null;
  const boundaryType=boundaryGeoJSON?.type;
  const polygons=boundaryType==="Polygon"?[boundaryGeoJSON.coordinates]:
    boundaryType==="MultiPolygon"?boundaryGeoJSON.coordinates:[];
  const rings=polygons.flatMap(poly=>Array.isArray(poly)?poly:[]);
  const kmlPoints=rings.flatMap(ring=>(Array.isArray(ring)?ring:[]).map(p=>({lon:Number(p?.[0]),lat:Number(p?.[1])})))
    .filter(p=>Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lon)&&Math.abs(p.lon)<=180);
  const hasBoundary=polygons.length>0&&kmlPoints.length>=3;
  const points=hasBoundary?kmlPoints:geo.points;
  const storedLat=Number(record?.latitude??record?.gpsLat??record?.lat),storedLon=Number(record?.longitude??record?.gpsLon??record?.lon);
  const hasStored=Number.isFinite(storedLat)&&Math.abs(storedLat)<=90&&Number.isFinite(storedLon)&&Math.abs(storedLon)<=180;
  const observation=field?.center&&Number.isFinite(Number(field.center.latitude))&&Number.isFinite(Number(field.center.longitude))
    ?{lat:Number(field.center.latitude),lon:Number(field.center.longitude)}:null;
  const gpsPoint=hasStored?{lat:storedLat,lon:storedLon}:null;
  const centre=observation||gpsPoint||geo.centroid||(hasBoundary?{lat:kmlPoints.reduce((a,p)=>a+p.lat,0)/kmlPoints.length,lon:kmlPoints.reduce((a,p)=>a+p.lon,0)/kmlPoints.length}:null);
  const centreSource=observation?"Field polygon reference point · reference only":gpsPoint?"stored field GPS reference point":"polygon-derived map reference only";
  const boundarySource=field?.boundary?.boundarySource||meta.boundary_source||(meta.source_reference==="Captured GPS perimeter"?"GPS coordinate walk":boundaryGeoJSON?"Uploaded KML":"Not available");
  const boundaryVersionId=field?.boundary?.boundaryVersionId||meta.boundary_version_id||(boundarySource==="GPS coordinate walk"?"Not applicable · GPS walk":"Not available");
  const boundaryAreaRaw=field?.boundary?.areaM2??meta.geometry_area_m2;
  const boundaryArea=boundaryAreaRaw===null||boundaryAreaRaw===undefined||boundaryAreaRaw===''?NaN:Number(boundaryAreaRaw);
  const boundaryVertices=Number(field?.boundary?.vertexCount??meta.geometry_vertex_count);
  if(!centre||points.length<3){
    return {image:null,geometry:geo,summary:[
      ["Field boundary geometry",hasBoundary?"Available":"Not available in saved observation provenance"],
      ["Boundary source",boundarySource],["Boundary version",boundaryVersionId],
      ["Geometry type / SRID",boundaryType?boundaryType+" / "+(field?.boundary?.geometrySrid||meta.geometry_srid||"Not available"):"Not available"],
      ["Boundary area",Number.isFinite(boundaryArea)?boundaryArea.toFixed(1)+" m²":"Not available"],
      ["Boundary vertices",Number.isFinite(boundaryVertices)?String(boundaryVertices):"Not available"],
      ["Extraction footprint","Complete field polygon required; no circle or centroid fallback"],
      ["Map status","Cannot render: no authoritative polygon coordinates or map reference are available"]
    ]};
  }
  const lats=points.map(p=>p.lat).concat([centre.lat]),lons=points.map(p=>p.lon).concat([centre.lon]);
  const padLat=Math.max(0.0005,(Math.max(...lats)-Math.min(...lats))*0.2),padLon=Math.max(0.0005,(Math.max(...lons)-Math.min(...lons))*0.2);
  const bounds={west:Math.min(...lons)-padLon,east:Math.max(...lons)+padLon,south:Math.max(-84,Math.min(...lats)-padLat),north:Math.min(84,Math.max(...lats)+padLat)};
  const W=1500,H=940,top=42,bottom=105,left=38,right=38,usableW=W-left-right,usableH=H-top-bottom;
  const merc=(lat,lon,z)=>{const n=256*Math.pow(2,z),x=(lon+180)/360*n,rad=Math.max(-85.05112878,Math.min(85.05112878,lat))*Math.PI/180,y=(1-Math.asinh(Math.tan(rad))/Math.PI)/2*n;return{x,y};};
  let zoom=18;
  for(let z=19;z>=10;z--){const a=merc(bounds.north,bounds.west,z),b=merc(bounds.south,bounds.east,z);if(b.x-a.x<=usableW*.92&&b.y-a.y<=usableH*.92){zoom=z;break;}}
  const nw=merc(bounds.north,bounds.west,zoom),se=merc(bounds.south,bounds.east,zoom);
  const scale=Math.min(usableW/Math.max(1,se.x-nw.x),usableH/Math.max(1,se.y-nw.y));
  const usedW=(se.x-nw.x)*scale,usedH=(se.y-nw.y)*scale,ox=left+(usableW-usedW)/2,oy=top+(usableH-usedH)/2;
  const project=(lat,lon)=>{const p=merc(lat,lon,zoom);return{x:ox+(p.x-nw.x)*scale,y:oy+(p.y-nw.y)*scale};};
  const canvas=document.createElement("canvas");canvas.width=W;canvas.height=H;
  const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Canvas unavailable for geospatial report map.");
  ctx.fillStyle="#f2f4f1";ctx.fillRect(0,0,W,H);
  let imageryLoaded=true;
  const minX=Math.floor(nw.x/256),maxX=Math.floor(se.x/256),minY=Math.floor(nw.y/256),maxY=Math.floor(se.y/256);
  const tileJobs=[];
  for(let x=minX;x<=maxX;x++)for(let y=minY;y<=maxY;y++){
    const url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/"+zoom+"/"+y+"/"+x;
    tileJobs.push(new Promise(resolve=>{
      const img=new Image();img.crossOrigin="anonymous";
      img.onload=()=>{try{ctx.drawImage(img,ox+(x*256-nw.x)*scale,oy+(y*256-nw.y)*scale,256*scale,256*scale);}catch(e){imageryLoaded=false;}resolve();};
      img.onerror=()=>{imageryLoaded=false;resolve();};img.src=url;
    }));
  }
  await Promise.all(tileJobs);
  if(!imageryLoaded){ctx.fillStyle="#eef2ed";ctx.fillRect(0,0,W,H);ctx.strokeStyle="#cbd5cf";ctx.lineWidth=1;
    for(let x=left;x<W-right;x+=70){ctx.beginPath();ctx.moveTo(x,top);ctx.lineTo(x,H-bottom);ctx.stroke();}
    for(let y=top;y<H-bottom;y+=70){ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(W-right,y);ctx.stroke();}
    ctx.fillStyle="#344054";ctx.font="bold 22px Arial";ctx.fillText("Satellite basemap unavailable · coordinate map shown",left+20,top+42);
  }
  if(hasBoundary){
    polygons.forEach(poly=>{
      ctx.beginPath();
      (Array.isArray(poly)?poly:[]).forEach(ring=>{
        const ringPoints=(Array.isArray(ring)?ring:[]).map(p=>project(Number(p[1]),Number(p[0]))).filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y));
        if(ringPoints.length<4)return;
        ringPoints.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));
        ctx.closePath();
      });
      ctx.fillStyle="rgba(227,179,78,0.22)";ctx.strokeStyle="#f2c14e";ctx.lineWidth=4;
      ctx.fill("evenodd");ctx.stroke();
    });
  }else if(geo.usable){
    const poly=points.map(p=>project(p.lat,p.lon));ctx.beginPath();poly.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();
    ctx.strokeStyle="#d97706";ctx.lineWidth=4;ctx.setLineDash([12,8]);ctx.stroke();ctx.setLineDash([]);
  }
  const cp=project(centre.lat,centre.lon);
  ctx.beginPath();ctx.arc(cp.x,cp.y,10,0,Math.PI*2);ctx.fillStyle="#e5484d";ctx.fill();ctx.strokeStyle="#fff";ctx.lineWidth=3;ctx.stroke();
  const markerLabel=observation?"Polygon point-on-surface · reference only":gpsPoint?"GPS reference point":"Map reference point only";
  ctx.fillStyle="#fff";ctx.font="bold 22px Arial";ctx.strokeStyle="#1f2937";ctx.lineWidth=4;ctx.strokeText(markerLabel,cp.x+16,cp.y-15);ctx.fillText(markerLabel,cp.x+16,cp.y-15);
  ctx.fillStyle="#1f2937";ctx.font="bold 20px Arial";ctx.fillText("N",W-82,top+38);ctx.beginPath();ctx.moveTo(W-72,top+50);ctx.lineTo(W-72,top+95);ctx.lineTo(W-84,top+77);ctx.moveTo(W-72,top+50);ctx.lineTo(W-60,top+77);ctx.strokeStyle="#1f2937";ctx.lineWidth=4;ctx.stroke();
  const metresPerPixel=Math.cos(centre.lat*Math.PI/180)*2*Math.PI*6378137/(256*Math.pow(2,zoom))/Math.max(.001,scale);
  const scaleM=Math.max(10,Math.pow(10,Math.floor(Math.log10(Math.max(1,usableW*metresPerPixel*.22)))));const scalePx=scaleM/metresPerPixel;
  ctx.fillStyle="#fff";ctx.fillRect(left+20,H-bottom+12,scalePx+24,48);ctx.strokeStyle="#1f2937";ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(left+32,H-bottom+35);ctx.lineTo(left+32+scalePx,H-bottom+35);ctx.stroke();ctx.font="bold 18px Arial";ctx.fillStyle="#1f2937";ctx.fillText(scaleM+" m",left+32,H-bottom+61);
  ctx.fillStyle="#fff";ctx.fillRect(W-700,H-bottom+5,660,72);ctx.fillStyle="#1f2937";ctx.font="bold 18px Arial";ctx.fillText("Legend",W-680,H-bottom+28);
  ctx.fillStyle="#f2c14e";ctx.fillRect(W-680,H-bottom+40,25,14);ctx.fillStyle="#1f2937";ctx.font="16px Arial";ctx.fillText(hasBoundary?"Field boundary extraction polygon":"GPS walk boundary polygon",W-645,H-bottom+53);
  ctx.fillStyle="#e5484d";ctx.beginPath();ctx.arc(W-390,H-bottom+47,6,0,Math.PI*2);ctx.fill();ctx.fillStyle="#1f2937";ctx.fillText("Point-on-surface · reference only",W-375,H-bottom+53);
  ctx.fillStyle="#1f2937";ctx.font="16px Arial";ctx.fillText("Basemap: Esri World Imagery · Coordinate reference: WGS84 (EPSG:4326)",left,H-17);
  const png=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));if(!png)throw new Error("Could not encode geospatial map image.");
  const bytes=await png.arrayBuffer();
  const summary=[
    ["Field boundary geometry",hasBoundary?"Available · complete "+boundaryType:"Not available"],
    ["Boundary source",boundarySource],["Boundary version",boundaryVersionId],
    ["Geometry type / SRID",hasBoundary?boundaryType+" / "+(field?.boundary?.geometrySrid||meta.geometry_srid||"4326"):"Not available"],
    ["Boundary area",Number.isFinite(boundaryArea)?boundaryArea.toFixed(1)+" m²":"Not available"],
    ["Boundary vertices",Number.isFinite(boundaryVertices)?String(boundaryVertices):String(kmlPoints.length)],
    ["Extraction footprint",hasBoundary?"Complete field polygon · all polygon parts and interior rings passed to Sentinel-1":"Field polygon provenance missing; extraction footprint cannot be independently rendered"],
    ["Reference point",centre.lat.toFixed(7)+", "+centre.lon.toFixed(7)+" · "+centreSource],
    ["Circular buffer","Not used"],
    ["Basemap status",imageryLoaded?"Esri World Imagery tiles loaded":"Satellite tiles unavailable; coordinate grid used instead"]
  ];
  const mapGeometry=hasBoundary?{valid:true,usable:true,validCount:kmlPoints.length,rawCount:kmlPoints.length,areaAcres:Number.isFinite(boundaryArea)?boundaryArea/4046.8564224:null,accuracyValues:[]}:geo;
  return {image:bytes,geometry:mapGeometry,summary,imageryLoaded,observationAvailable:!!observation,centreSource,hasBoundary};
}

async function s1AuditorLoadLogoPng() {
  const script=[...document.scripts].find(s=>/s1-backscatter\.js(?:\?|$)/.test(s.src));
  if(!script?.src) return null;
  const logoUrl=new URL("assets/sage-harvest-logo.svg",script.src).href;
  const response=await fetch(logoUrl,{cache:"force-cache"});
  if(!response.ok) throw new Error("Sage Harvest logo asset could not be loaded ("+response.status+").");
  const svg=await response.text();
  const url=URL.createObjectURL(new Blob([svg],{type:"image/svg+xml;charset=utf-8"}));
  try {
    const img=new Image();
    await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error("Sage Harvest logo could not be rendered."));img.src=url;});
    const ratio=img.naturalWidth/img.naturalHeight;
    const width=1800,height=Math.round(width/ratio);
    const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Canvas is unavailable for logo rendering.");
    ctx.clearRect(0,0,width,height);ctx.drawImage(img,0,0,width,height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
    if(!blob)throw new Error("Sage Harvest logo PNG encoding failed.");
    return new Uint8Array(await blob.arrayBuffer());
  } finally { URL.revokeObjectURL(url); }
}

function s1AuditorReportReference(field,generatedAt) {
  const date=new Date(generatedAt||Date.now());
  const stamp=Number.isNaN(date.getTime())?new Date():date;
  const day=stamp.toISOString().slice(0,10).replace(/-/g,"");
  const random=()=>Math.floor(Math.random()*0x1000000).toString(16).padStart(6,"0").toUpperCase();
  return "SH-dMRV-"+day+"-"+s1AuditorFieldLabel(field).slice(0,18)+"-"+random();
}
function s1AuditorEvidenceQuality(field,geoMap) {
  const rows=(field.observations||[]).slice().sort((a,b)=>String(a.date).localeCompare(String(b.date)));
  const raw=field.rawRows||[];
  const dates=rows.map(r=>String(r.date||"")).filter(Boolean);
  const gaps=[];
  for(let i=1;i<dates.length;i++){
    const a=Date.parse(dates[i-1]+"T00:00:00Z"),b=Date.parse(dates[i]+"T00:00:00Z");
    if(Number.isFinite(a)&&Number.isFinite(b))gaps.push((b-a)/86400000);
  }
  const sortedGaps=gaps.slice().sort((a,b)=>a-b);
  const medianGap=sortedGaps.length?(sortedGaps.length%2?sortedGaps[(sortedGaps.length-1)/2]:(sortedGaps[sortedGaps.length/2-1]+sortedGaps[sortedGaps.length/2])/2):null;
  const acquisitionSeconds=raw.map(r=>new Date(r.acquired_at).getUTCHours()*3600+new Date(r.acquired_at).getUTCMinutes()*60+new Date(r.acquired_at).getUTCSeconds()).filter(Number.isFinite);
  const timeSpread=acquisitionSeconds.length?Math.max(...acquisitionSeconds)-Math.min(...acquisitionSeconds):null;
  const pixels=raw.map(r=>Number(r.pixel_count)).filter(v=>Number.isFinite(v)&&v>=0).sort((a,b)=>a-b);
  const median=pixels.length?(pixels.length%2?pixels[(pixels.length-1)/2]:(pixels[pixels.length/2-1]+pixels[pixels.length/2])/2):null;
  const geometry=geoMap?.geometry;
  const geomStatus=geometry?.valid?"Valid ring · basic geometry checks passed":geometry?.usable?"Boundary present · geometry requires review":"No usable polygon boundary";
  const rowsOut=[
    ["Evidence dimension","Observed result","Review indicator"],
    ["Sentinel-1 acquisitions",String(rows.length),rows.length?"Available":"No observations in selected period"],
    ["Acquisition coverage",dates.length?dates[0]+" to "+dates[dates.length-1]:"Not available",dates.length?"Actual acquisition dates":"No date coverage"],
    ["Largest interval between acquisitions",gaps.length?Math.max(...gaps).toFixed(0)+" days":"Not calculable",gaps.length?(Math.max(...gaps)>18?"Gap exceeds 18 days · inspect time-series continuity":"No interval above 18 days"):"Insufficient acquisitions to assess"],
    ["Median observed acquisition interval",medianGap===null?"Not calculable":medianGap.toFixed(1)+" days","Descriptive baseline from this selected series; not a guaranteed satellite revisit schedule"],
    ["UTC acquisition-time spread",timeSpread===null?"Not available":Math.floor(timeSpread/3600)+" h "+Math.floor((timeSpread%3600)/60)+" min "+(timeSpread%60)+" sec",acquisitionSeconds.length>1?"Observed time-of-day variation; no tolerance-based anomaly threshold applied":"Insufficient timestamps to compare"],
    ["Valid-pixel count per saved row",pixels.length?"Min "+Math.min(...pixels)+" · median "+median+" · max "+Math.max(...pixels):"Not available",pixels.length?"Pixel-count metadata available":"No valid pixel-count metadata"],
    ["Field boundary geometry",field.boundaryGeoJSON?"Polygon/MultiPolygon geometry retained with observation provenance":"Not retained in this fresh extraction",field.boundaryGeoJSON?(field.boundary?.boundarySource||"Field boundary")+" · version "+(field.boundary?.boundaryVersionId||"not versioned"):"No authoritative field-boundary geometry available"],
    ["Polygon reference point",field.center?.latitude!=null&&field.center?.longitude!=null?String(field.center.latitude)+", "+String(field.center.longitude):"Not available",field.boundaryGeoJSON?"Field boundary reference point · not used for extraction":"No field-boundary reference point"]
  ];
  return rowsOut;
}

function s1AuditorResolveSentinel2(field,from,to) {
 const cached=window.s2DrainageAuditState?.byFieldId?.[String(field.fieldId)];
 if(!cached) return {error:"Sentinel-2 extraction was not completed for this field; no optical values have been reconstructed."};
 if(cached.error) return {error:cached.error};
 if(String(cached.from)!==String(from)||String(cached.to)!==String(to)) return {error:"Sentinel-2 date range does not match this report."};
 if(!Array.isArray(cached.observations)||!cached.observations.length) return {error:"Sentinel-2 response contained no usable interval observations."};
 return cached;
}
function s1AuditorIntegratedConclusion(s2,events) {
 const count=(events||[]).length;
 if(!s2?.observations?.length) return "Preliminary screening conclusion: Sentinel-1 identified "+count+" candidate radar transition(s). Sentinel-2 optical evidence is unavailable in this report, so no multi-sensor corroboration can be stated. Auditor verification against field records and ground evidence remains necessary.";
 const rows=s2.observations.slice().sort((a,b)=>String(a.intervalFrom||a.date).localeCompare(String(b.intervalFrom||b.date)));
 const overlap=(events||[]).filter(e=>rows.some(o=>{const a=Date.parse(String(o.intervalFrom||o.date).slice(0,10)+"T00:00:00Z"),b=Date.parse(String(o.intervalTo||o.date).slice(0,10)+"T00:00:00Z"),x=Date.parse(e.before.date+"T00:00:00Z"),y=Date.parse(e.after.date+"T00:00:00Z");return Number.isFinite(a)&&Number.isFinite(b)&&a<=y&&b>=x;})).length;
 const start=rows[0].intervalFrom||rows[0].date,end=rows[rows.length-1].intervalTo||rows[rows.length-1].date;
 return "Preliminary multi-sensor screening conclusion: Sentinel-1 identified "+count+" candidate radar transition(s). Sentinel-2 returned "+rows.length+" optical interval(s) covering "+String(start).slice(0,10)+" to "+String(end).slice(0,10)+"; "+overlap+" of the candidate radar transition window(s) overlap a returned optical interval. This is complementary temporal evidence only. Optical index trends are not a direct drainage measurement. Sentinel-2 values are returned in P5D aggregation intervals; interval start/end dates must not be presented as individual scene acquisition timestamps. Cloud filtering and missing acquisitions further limit event-level attribution. The satellite evidence should therefore be treated as a screening layer and reconciled with dated water-management logs, field registers, geotagged photographs and an auditor field check before any compliance conclusion.";
}
function s1AuditorS2Takeaways(s2,events) {
 if(!s2?.observations?.length) return ["No Sentinel-2 optical intervals are available; no optical corroboration is inferred."];
 const rows=s2.observations.slice().sort((a,b)=>String(a.intervalFrom||a.date).localeCompare(String(b.intervalFrom||b.date)));
 const keys=["ndvi","ndmi","ndre","evi","savi"],fmt=v=>Number.isFinite(Number(v))?Number(v).toFixed(4):"not supplied",out=[];
 const first=rows[0],last=rows[rows.length-1];
 keys.forEach(k=>{const a=first.indices?.[k]?.mean,b=last.indices?.[k]?.mean;if(Number.isFinite(Number(a))&&Number.isFinite(Number(b))){const d=Number(b)-Number(a),pct=Number(a)!==0?d/Number(a)*100:null;out.push(k.toUpperCase()+" mean: "+fmt(a)+" ("+(first.intervalFrom||first.date)+" to "+(first.intervalTo||"")+") → "+fmt(b)+" ("+(last.intervalFrom||last.date)+" to "+(last.intervalTo||"")+")"+(pct===null?"":"; change "+(d>0?"+":"")+d.toFixed(4)+" ("+(pct>0?"+":"")+pct.toFixed(1)+"%)."));}});
 if(!out.length)out.push("Returned intervals did not include usable mean values for trend comparison.");
 (events||[]).forEach((e,i)=>{const start=Date.parse(e.before.date+"T00:00:00Z"),end=Date.parse(e.after.date+"T00:00:00Z");const related=rows.filter(o=>{const a=Date.parse(String(o.intervalFrom||o.date).slice(0,10)+"T00:00:00Z"),b=Date.parse(String(o.intervalTo||o.date).slice(0,10)+"T00:00:00Z");return Number.isFinite(a)&&Number.isFinite(b)&&a<=end&&b>=start;});if(related.length){const vals=related.map(o=>fmt(o.indices?.ndmi?.mean));out.push("Candidate event "+(i+1)+" ("+e.before.date+" to "+e.after.date+"): "+related.length+" Sentinel-2 interval(s) overlap the radar transition window; NDMI means "+vals.join(", ")+". This is complementary temporal context, not confirmation of drainage.");}else out.push("Candidate event "+(i+1)+" ("+e.before.date+" to "+e.after.date+"): no returned Sentinel-2 interval overlaps this transition window; event-specific optical corroboration is unavailable.");});
 return out;
}

async function s1AuditorBuildDocx(field,record,context) {
  const d=window.docx;
  const children=[];
  const push=(text,opts)=>children.push(s1AuditorParagraph(text,opts));
  let logoPng=null;
  try { logoPng=await s1AuditorLoadLogoPng(); } catch(error) { console.warn("Sage Harvest report logo unavailable:",error); }
  if(logoPng) children.push(new d.Paragraph({alignment:d.AlignmentType.CENTER,spacing:{after:90},children:[new d.ImageRun({data:logoPng,transformation:{width:250,height:91}})]}));
  else children.push(s1AuditorHeading("SAGE HARVEST AGRO",1));
  children.push(new d.Paragraph({alignment:d.AlignmentType.CENTER,spacing:{after:100},children:[new d.TextRun({text:"SEED PRODUCTION INTELLIGENCE",bold:true,size:24,color:"1F5135"})]}));
  children.push(new d.Paragraph({alignment:d.AlignmentType.CENTER,spacing:{after:240},children:[new d.TextRun({text:"dMRV – Multi-sensor Satellite Evidence for Drainage Event Screening",bold:true,size:22,color:"344054"})]}));
  const reportReference=s1AuditorReportReference(field,context.generatedAt);
  push("FIELD AUDIT EVIDENCE REPORT · "+field.fieldNo,{bold:true,size:26});
  push("dMRV CONCEPT & FRAMEWORK ORIGINATOR: RAJA VADLAMANI",{bold:true,size:16,color:"1F5135"});
  push("Intellectual property attribution: Original dMRV concept, framework, analytical methodology and report architecture attributed to Raja Vadlamani. See the Intellectual Property and Attribution Notice at the end of this report.",{size:15,color:"475467"});
  push("Report reference: "+reportReference,{bold:true,color:"1F5135"});
  push("Generated: "+s1AuditorDate(context.generatedAt));
  push("Observation-data SHA-256: "+(context.observationHash||"Not available"));
  push("Company workspace: Authenticated company-scoped dual-sensor provider extraction");
  children.push(s1AuditorHeading("1. Executive summary and field identification"));
  const summaryEvents=s1BackscatterSingleDrainageEvents(field.observations||[]);
  const summaryConfidence=summaryEvents.some(e=>String(e.signalBasis||"").includes("Open-water"))?"Moderate screening signal":summaryEvents.length?"Low screening signal":"No candidate event flagged";
  const summaryFlags=[];
  if(!(field.observations||[]).length)summaryFlags.push("No acquisition observations returned in this session");
  if(!field.boundaryGeoJSON)summaryFlags.push("No field boundary polygon returned by the extraction endpoint");
  if((field.observations||[]).some((r,i,a)=>i>0&&(Date.parse(r.date+"T00:00:00Z")-Date.parse(a[i-1].date+"T00:00:00Z"))/86400000>18))summaryFlags.push("Acquisition gap exceeds 18 days");
  push("Finding: "+(summaryEvents.length?summaryEvents.length+" candidate single drainage transition(s) identified":"No candidate single drainage transition identified"),{bold:true,size:21,color:"B45309"});
  push("Screening confidence: "+summaryConfidence);
  push("Boundary linkage: extraction uses the registered KML polygon when available; otherwise it uses the GPS perimeter walk saved against the same Beta field record. The boundary source is recorded with the observation provenance. Administrative location labels are not independently verified.");
  push("Data-quality flags: "+(summaryFlags.length?summaryFlags.join("; "):"No Release 1 screening flags identified; this is not a certification of evidence quality."));
  push("Each candidate drainage-transition signature is reported as an acquisition-bounded detection interval: from the last observed water-related radar condition to the next acquisition outside both water-related reference bands. The actual drainage date and field activity require independent validation.");
  const coords=field.center||{};
  const metadata=[
    ["Beta field record reference",field.fieldNo],["Registered field code",field.boundary?.fieldCode||"Not available"],
    ["Boundary source reference",field.boundary?.sourceReference||"Not available"],["Crop (Beta record)",record?.crop||"Not available"],
    ["field polygon reference point latitude",coords.latitude??"Not available"],["field polygon reference point longitude",coords.longitude??"Not available"],
    ["Reference-point method",coords.method||"Not available"],["Extraction footprint","Complete field boundary polygon"],
    ["Selected extraction period",context.from+" to "+context.to],
    ["Relative orbit filter",context.relativeOrbit||"All saved orbits"],["Pass-direction filter",context.orbitDirection==="AUTO"?"All saved pass directions":context.orbitDirection]
  ];
  children.push(s1AuditorTable(["Field","Value"],metadata));
  children.push(s1AuditorHeading("2. Geospatial field identification and observation footprint"));
  const geoMap=await s1AuditorBuildGeospatialMap(record,field);
  if(geoMap.image){
    children.push(new d.Paragraph({alignment:d.AlignmentType.CENTER,spacing:{after:120},children:[new d.ImageRun({data:geoMap.image,transformation:{width:900,height:564}})]}));
    push("Map overlay: the complete field-boundary polygon is shaded in gold, including all polygon parts and interior rings. The red point marks the polygon point-on-surface for map reference only; no circular extraction buffer is used.");
  } else push("No geospatial map could be rendered because neither a usable field boundary nor a valid stored GPS / observation coordinate was available.");
  children.push(s1AuditorTable(["Geospatial evidence","Recorded value"],geoMap.summary));
  push("Geometry and area notes: the extraction geometry is the KML or GPS-walk Polygon/MultiPolygon stored with the observation provenance. Its recorded area and vertex count refer to that field boundary, not a cadastral survey. The reference point is not used to define the extraction footprint.");
  children.push(s1AuditorHeading("3. Satellite observation graphs"));
  const svg=s1AuditorBuildChartSvg(field);
  if(svg){
    const png=await s1AuditorSvgToPng(svg);
    children.push(new d.Paragraph({alignment:d.AlignmentType.CENTER,children:[new d.ImageRun({data:png,transformation:{width:900,height:532}})]}));
    push("Graph series: VV, VH and VV−VH in dB. Points represent actual Sentinel-1 acquisition dates; gaps are not interpolated. Red shading denotes a candidate 10-calendar-day screening window where the event rule is met.");
  } else push("No graph can be plotted because no valid acquisition observations were returned for this field and period.");
  children.push(s1AuditorHeading("3A. Sentinel-2 complementary optical evidence"));
  const s2=context.sentinel2;
  if(s2?.observations?.length){
    push("Sentinel-2 optical statistics retrieved using the same Seed Intelligence EO Worker request contract as Field Application View. The full field-boundary Polygon/MultiPolygon is supplied together with its bounding box; provider statistics are reported for the supplied field geometry.");
    if(window.s2DrainageAuditBuildChartSvg){
      const s2Svg=window.s2DrainageAuditBuildChartSvg(s2);
      const s2Png=await s1AuditorSvgToPng(s2Svg);
      children.push(new d.Paragraph({alignment:d.AlignmentType.CENTER,spacing:{before:60,after:80},children:[new d.ImageRun({data:s2Png,transformation:{width:900,height:567}})]}));
      push("Sentinel-2 index time series: solid lines show interval means and dashed lines show medians (P50). P5D intervals are plotted as aggregation windows; missing intervals are not interpolated.",{size:14,color:"475467"});
    }
    children.push(s1AuditorTable(["Observation interval (UTC)","NDVI mean","NDVI P50","NDMI mean","NDMI P50","NDRE mean","NDRE P50","EVI mean","EVI P50","SAVI mean","SAVI P50","Sample pixels","No-data pixels"],s2.observations.map(o=>{const v=o.indices||{};const n=k=>v[k]||{};return [String(o.intervalFrom||o.date)+" to "+String(o.intervalTo||""),n("ndvi").mean??"—",n("ndvi").median??"—",n("ndmi").mean??"—",n("ndmi").median??"—",n("ndre").mean??"—",n("ndre").median??"—",n("evi").mean??"—",n("evi").median??"—",n("savi").mean??"—",n("savi").median??"—",Math.max(0,...Object.values(v).map(x=>x.sampleCount||0)),Math.max(0,...Object.values(v).map(x=>x.noDataCount||0))]})));
    children.push(s1AuditorTable(["Interval","Index","Sample count","No-data count"],s2.observations.flatMap(o=>Object.entries(o.indices||{}).map(([key,v])=>[String(o.intervalFrom||o.date)+" to "+String(o.intervalTo||""),key.toUpperCase(),v.sampleCount??"Not supplied",v.noDataCount??"Not supplied"]))));
    const s2Ordered=s2.observations.slice().sort((a,b)=>String(a.intervalFrom||a.date).localeCompare(String(b.intervalFrom||b.date)));
    const s2Missing=s2Ordered.slice(1).map((o,i)=>({from:String(s2Ordered[i].intervalTo||s2Ordered[i].date).slice(0,10),to:String(o.intervalFrom||o.date).slice(0,10)})).filter(g=>g.from&&g.to&&Date.parse(g.to+"T00:00:00Z")>Date.parse(g.from+"T00:00:00Z"));
    if(s2Missing.length) children.push(s1AuditorTable(["Previous interval end","Next interval start","Unobserved gap"],s2Missing.map(g=>[g.from,g.to,Math.round((Date.parse(g.to+"T00:00:00Z")-Date.parse(g.from+"T00:00:00Z"))/86400000)+" days"])));
    children.push(s1AuditorTable(["Sentinel-2 provenance","Value"],[["Worker",s2.worker||"seed-intelligence-eo"],["Worker status",s2.status||"Not supplied"],["Audit run ID",s2.auditRunId||context.auditRunId||"Not available"],["Audit evidence SHA-256",s2.evidenceSha256||context.evidenceSha256||"Not available"],["Platform request time (UTC)",s2.requestedAt||context.auditRequestedAt||"Not supplied"],["Provider measurement time",s2.measuredAt||"Not supplied"],["Worker response timestamp",s2.providerResponseTimestamp||"Not supplied"],["Request contract",s2.requestContract||"Not supplied"],["Spatial scope","Full KML or GPS-walk field Polygon/MultiPolygon plus bbox; provider geometryPixelCount="+(s2.geometryPixelCount??"not supplied")],["Requested range",s2.from+" to "+s2.to],["Observation count",s2.observations.length],["Aggregation interval","P5D; returned interval dates are not asserted to be individual scene acquisition timestamps"],["Cloud filter","maxCloudCoverage: 20%; mosaickingOrder: leastCC"],["Pixel metadata note","geometryPixelCount, sampleCount and noDataCount are separate provider fields; no arithmetic reconciliation is assumed"]]));
  } else {
    push(s2?.error ? "Sentinel-2 evidence was requested but could not be included: "+s2.error : "Sentinel-2 evidence was not requested or was unavailable for this report. Sentinel-1 findings remain independently reportable.");
  }
  children.push(s1AuditorHeading("4. Integrated evidence synthesis and preliminary screening conclusion"));
  push(s1AuditorIntegratedConclusion(s2,s1BackscatterSingleDrainageEvents(field.observations||[])));
  children.push(s1AuditorHeading("5. Interpretation and screening findings"));
  push(s1AuditorInterpretation(field));
  const events=s1BackscatterSingleDrainageEvents(field.observations||[]);
  if(events.length){
    children.push(s1AuditorTable(["Candidate signature","Last wet / water-related observation","First subsequent observation outside water-related bands","Detection interval (actual acquisition dates)","Signal basis","Confidence","Gap (days)"],events.map((e,i)=>[
      "Signature "+(i+1),e.before.date,e.after.date,e.before.date+" to "+e.after.date,e.signalBasis,e.confidence,e.gapDays.toFixed(0)
    ])));
    push("The detection interval is bounded by the last actual acquisition matching a water-related reference band and the next actual acquisition outside both water-related bands. The actual date and occurrence of drainage activity are not established by satellite observations alone and require independent field validation.");
  }
  const dry=s1BackscatterDryIntervals(field.observations||[]);
  if(dry.length){
    push("Persistent dry-like reference-band intervals:");
    children.push(s1AuditorTable(["Interval","First acquisition","Last acquisition","Acquisition count"],dry.map((run,i)=>["Period "+(i+1),run[0].date,run[run.length-1].date,run.length])));
  }
  children.push(s1AuditorHeading("5. Complete extracted observation records"));
  push("The following rows reproduce the fresh field-level observations returned for this browser session. They are field-level median backscatter statistics, not the original full-resolution Sentinel-1 GRD raster pixels.");
  const rawRows=(field.rawRows||[]).map(r=>[
    r.acquisition_id,r.acquired_at,r.source_metadata?.statistics_time_range?(r.source_metadata.statistics_time_range.from+" to "+r.source_metadata.statistics_time_range.to):"Not retained",r.relative_orbit,r.orbit_direction,
    r.vv_db,r.vh_db,r.vv_minus_vh_db,r.pixel_count,
    r.source_metadata?.geometry_pixel_count??"Not returned",r.source_metadata?.valid_coverage_pct??"Not returned",
    Array.isArray(r.source_metadata?.product_names)?r.source_metadata.product_names.join(" | "):(r.source_metadata?.product_name||"Not retained in this observation")
  ]);
  if(rawRows.length)children.push(s1AuditorTable(["Acquisition ID","Acquired at (UTC)","Statistics time range (UTC)","Relative orbit","Pass","VV dB","VH dB","VV−VH dB","Valid pixels","Geometry pixels","Coverage %","Catalogue product name"],rawRows));
  else push("No extracted observation rows are available for this field in the selected period.");
  children.push(s1AuditorHeading("6. Reference bands and classification rule"));
  children.push(s1AuditorTable(["Reference label","VV range (dB)","VH range (dB)"],s1BackscatterReferenceBands().map(b=>[b.label,b.vv[0]+" to "+b.vv[1],b.vh[0]+" to "+b.vh[1]])));
  push("A reference match is assigned only when both VV and VH fall within the same paired band. Overlapping or unmatched observations are not forced into a class.");
  children.push(s1AuditorHeading("7. Field activity annotations"));
  const anns=context.annotations.filter(a=>String(a.field_record_id)===String(field.fieldId));
  if(anns.length)children.push(s1AuditorTable(["Event type","Event date","Notes","Created at"],anns.map(a=>[a.event_type,a.event_date,a.notes||"",a.created_at||""])));
  else push("No user-entered planting, drainage or harvest annotations were found for this field within the selected date range.");
  push("These annotations are user-entered records. They are not satellite-detected events.");
  children.push(s1AuditorHeading("8. Processing and evidence provenance"));
  const provenance=[
    ["Report reference",reportReference],
    ["Audit run ID",context.auditRunId||"Not available"],
    ["Audit evidence record ID",context.auditEvidenceId||"Not available"],
    ["Audit evidence SHA-256",context.evidenceSha256||"Not available"],
    ["Audit requested at (UTC)",context.auditRequestedAt||"Not available"],
    ["Sentinel-1 provider request timestamp (UTC)",field.sentinel1RequestedAt||"Not supplied"],
    ["Sentinel-1 provider measurement timestamp (UTC)",field.sentinel1MeasuredAt||"Not supplied"],["Sentinel-1 Worker response timestamp (UTC)",field.sentinel1ProviderTimestamp||"Not supplied"],
    ["Satellite source","Copernicus Sentinel-1 GRD, IW, dual-polarisation VV/VH"],
    ["Configured processing chain","GAMMA0 terrain-corrected; orthorectified using Copernicus DEM 30 m"],
    ["Field statistic","Median of valid pixels within the complete field-boundary polygon"],
    ["Configured processing version","S1-GRD-GAMMA0-TERRAIN-MEDIAN-KML-POLYGON-1.0"],["Observation-data SHA-256",context.observationHash||"Not available"],
    ["Database source","Fresh authenticated Sentinel-1 and Sentinel-2 provider requests; raw provider evidence is retained in public.drainage_audit_runs"],
    ["Extraction footprint","Complete field boundary polygon"],
    ["Acquisition date range",context.from+" to "+context.to],
    ["Export generation timestamp",s1AuditorDate(context.generatedAt)]
  ];
  children.push(s1AuditorTable(["Parameter","Value"],provenance));
  children.push(s1AuditorHeading("9. Limitations and auditor notes"));
  [
    "This report contains extracted field-level summary observations. It does not embed or replace the original Sentinel-1 GRD source scenes or per-pixel raster measurements.",
    "The observation footprint is the complete KML or GPS-walk field polygon. The stored polygon reference coordinate is only a map reference and is not used for extraction.",
    "Reference bands are indicative screening ranges and have not been locally calibrated for this field, crop stage, soil type or incidence geometry.",
    "Backscatter changes can be influenced by crop phenology, surface roughness, incidence geometry, mixed pixels and water conditions. A radar signature is not direct proof of a farmer's drainage operation.",
    "No daily values are interpolated. Acquisition gaps are genuine gaps between satellite observations. Drainage events shorter than the actual gap between acquisitions may be missed or only partially bounded.",
     "The preceding and following actual acquisitions bracket the candidate radar transition; the detection interval is not a confirmed date or proof of field drainage activity.",
    "A missing signature is not proof of wetness or dryness. Raw observations are reported independently of signature detection.",
    "User-entered activity annotations are shown separately from algorithmic satellite screening findings.",
    "Sentinel-2 request supplies the complete field-boundary Polygon/MultiPolygon together with a derived bounding box; the bounding box does not replace the polygon geometry. Provider geometryPixelCount, sampleCount and noDataCount are separate provider-reported metadata fields and are not assumed to be arithmetically interchangeable. Optical observations can be affected by cloud, cloud shadow, haze, mixed pixels and crop phenology."
  ].forEach(t=>push("• "+t));
  children.push(s1AuditorHeading("10. Data completeness and evidence quality review"));
  push("This is a transparent completeness checklist, not an accuracy score or certification. Indicators describe the records available to this report and should be reviewed in context.");
  children.push(s1AuditorTable(s1AuditorEvidenceQuality(field,geoMap)[0],s1AuditorEvidenceQuality(field,geoMap).slice(1)));
  push("Field "+field.fieldNo+": "+(field.rawRows||[]).length+" fresh Sentinel-1 observation row(s), "+(field.observations||[]).length+" distinct plotted acquisition observation(s), "+events.length+" candidate drainage transition(s), and "+dry.length+" persistent dry-like interval(s).");
  push("Acquisition count refers to the distinct observations plotted in this report. Pixel-count statistics describe the stored field-level extraction metadata; they do not independently establish positional accuracy or field-boundary overlap.");
  children.push(new d.Paragraph({children:[new d.PageBreak()]}));
  children.push(s1AuditorHeading("11. Independent auditor verification and review record"));
  push("To be completed by the reviewing auditor. This page records independent checks and must not be interpreted as completed or approved by Sage Harvest Agro.");
  const reviewRows=[
    ["Auditor / organisation","____________________________________________________________"],
    ["Auditor designation","____________________________________________________________"],
    ["Review date","____________________________________________________________"],
    ["Field visit date (if applicable)","____________________________________________________________"],
    ["Field / farmer identity checked","☐ Yes  ☐ No  ☐ Not checked"],
    ["GPS boundary / coordinates checked","☐ Yes  ☐ No  ☐ Not checked"],
    ["Ground records reviewed","☐ Water-management log  ☐ Field register  ☐ Geotagged photos  ☐ Farmer statement  ☐ Other: __________"],
    ["Satellite evidence reviewed","☐ Sentinel-1 dates / VV / VH  ☐ Candidate transition  ☐ Sentinel-2 imagery / indices  ☐ Extraction footprint"],
    ["Material discrepancy identified","☐ No  ☐ Yes · details below"],
    ["Auditor assessment","☐ Consistent with records reviewed  ☐ Partially consistent  ☐ Not supported  ☐ Unable to conclude"],
    ["Evidence / document references","____________________________________________________________\n____________________________________________________________"],
    ["Auditor observations and limitations","____________________________________________________________\n____________________________________________________________\n____________________________________________________________"],
    ["Follow-up required / action owner","____________________________________________________________"],
    ["Auditor signature / date","____________________________________________________________"]
  ];
  children.push(s1AuditorTable(["Verification item","Auditor entry"],reviewRows));
  push("Independence statement: The auditor's assessment above is an independent review entry. Satellite-derived screening outputs, field-team annotations and auditor conclusions are separate evidence categories.");
  children.push(s1AuditorHeading("12. Intellectual property and attribution notice"));
  push("Originator attribution: Raja Vadlamani.",{bold:true,size:21,color:"1F5135"});
  push("The dMRV concept, framework, analytical methodology and report architecture presented in this report are attributed to Raja Vadlamani. This attribution identifies the stated originator of the dMRV framework; it is not, by itself, a legal determination of ownership of every element incorporated in the report.");
  push("This notice is intended to assert and communicate the originator's intellectual property interest in the original dMRV concept, framework, methodology and authored report structure, to the extent such rights subsist under applicable law and are not subject to prior contractual or other rights.");
  push("No part of the original dMRV framework or authored materials may be reproduced, adapted, distributed, published or used for commercial purposes without prior written permission from the relevant rights holder, except where permitted by law or an applicable written licence.");
  push("Third-party materials and rights: Sentinel-1 and other satellite data, basemaps, software libraries, platform services, trademarks and other third-party materials remain subject to their respective owners' terms, licences and attribution requirements. This notice does not claim ownership of those materials.");
  push("Rights clarification: The legal ownership and permitted use of any work created under employment, consultancy, service, funding, collaboration or other agreements remain subject to the applicable agreement and law. This report notice does not override those arrangements.");
  push("For permissions or rights enquiries, contact the originator or the relevant rights holder through an independently verified contact channel.");
  push("End of field report.");
  const doc=new d.Document({sections:[{properties:{page:{size:{orientation:d.PageOrientation.LANDSCAPE}}},children}]});
  return d.Packer.toBlob(doc);
}

async function s1BackscatterGenerateSingleAuditorReport() {
  const button=document.getElementById("s1AuditorSingleReport");
  const setStatus=message=>{const el=document.getElementById("s1AuditorStatus");if(el)el.textContent=message;};
  if(!window.docx){setStatus("The Word report library did not load. Refresh the page and try again.");return;}
  if(!supabaseClient||!activeCompanyId){setStatus("An authenticated company session is required to generate the report.");return;}
  const id=s1BackscatterState.selectedIds?.[0];
  const record=s1BackscatterFields().find(f=>String(f.id)===String(id));
  if(!id||!record){setStatus("Select one eligible paddy/rice field first.");return;}
  const from=document.getElementById("s1From")?.value||s1BackscatterState.from;
  const to=document.getElementById("s1To")?.value||s1BackscatterState.to;
  const bufferM=0;
  const orbitText=document.getElementById("s1Orbit")?.value||s1BackscatterState.relativeOrbit||"";
  const direction=document.getElementById("s1Direction")?.value||s1BackscatterState.orbitDirection||"AUTO";
  if(!from||!to||from>to){setStatus("Choose a valid acquisition start and end date before generating the report.");return;}
  if((Date.parse(to+"T00:00:00Z")-Date.parse(from+"T00:00:00Z"))/86400000>365){setStatus("The report date range cannot exceed 365 days.");return;}
  if(bufferM!==0){setStatus("This report uses the complete field-boundary polygon.");return;}
  if(button)button.disabled=true;
  setStatus("Retrieving saved Sentinel-1 observations for "+record.fieldNo+"…");
  try{
    let q=supabaseClient.from("s1_backscatter_observations")
      .select("field_record_id,field_no,acquisition_id,acquired_at,relative_orbit,orbit_direction,vv_db,vh_db,vv_minus_vh_db,pixel_count,buffer_m,center_lat,center_lon,center_method,processing_version,source_metadata")
      .eq("company_id",activeCompanyId).eq("field_record_id",id)
      .gte("acquired_at",from+"T00:00:00.000Z").lte("acquired_at",to+"T23:59:59.999Z")
      .eq("buffer_m",0).eq("processing_version","S1-GRD-GAMMA0-TERRAIN-MEDIAN-KML-POLYGON-1.0").order("acquired_at",{ascending:true});
    if(orbitText)q=q.eq("relative_orbit",Number(orbitText));
    if(direction!=="AUTO")q=q.eq("orbit_direction",direction);
    const {data,error}=await q;
    if(error)throw new Error("Could not retrieve observations: "+error.message);
    const {data:annotationRows,error:annotationError}=await supabaseClient.from("s1_backscatter_annotations")
      .select("field_record_id,field_no,event_type,event_date,notes,created_at")
      .eq("company_id",activeCompanyId).eq("field_record_id",id)
      .gte("event_date",from).lte("event_date",to).order("event_date",{ascending:true});
    if(annotationError)throw new Error("Could not retrieve field activity annotations: "+annotationError.message);
    const rawRows=data||[];
    const observations=rawRows.map(r=>({
      acquisitionId:r.acquisition_id,date:String(r.acquired_at).slice(0,10),acquiredAt:r.acquired_at,
      relativeOrbit:Number(r.relative_orbit),orbitDirection:r.orbit_direction,
      vvDb:Number(r.vv_db),vhDb:Number(r.vh_db),vvMinusVhDb:Number(r.vv_minus_vh_db),pixelCount:Number(r.pixel_count)
    }));
    const pairs=new Map();
    rawRows.forEach(r=>{const k=r.relative_orbit+"|"+r.orbit_direction,a=pairs.get(k)||[];a.push(r);pairs.set(k,a);});
    const chosen=[...pairs.entries()].sort((a,b)=>b[1].length-a[1].length)[0];
    const meta=chosen?.[1]?.[0]||rawRows[0]||{};
    const sourceMeta=meta.source_metadata||{};
    const field={fieldId:String(record.id),fieldNo:record.fieldNo,bufferM:0,center:{latitude:meta.center_lat===null||meta.center_lat===undefined?null:Number(meta.center_lat),longitude:meta.center_lon===null||meta.center_lon===undefined?null:Number(meta.center_lon),method:meta.center_method||"No saved observation reference"},boundaryGeoJSON:sourceMeta.boundary_geojson||null,boundary:{boundaryVersionId:sourceMeta.boundary_version_id,fieldCode:sourceMeta.field_code,sourceReference:sourceMeta.source_reference,geometryType:sourceMeta.geometry_type,geometrySrid:sourceMeta.geometry_srid,areaM2:sourceMeta.geometry_area_m2,vertexCount:sourceMeta.geometry_vertex_count},observations,rawRows};
    const context={from,to,bufferM,relativeOrbit:orbitText,orbitDirection:direction,annotations:annotationRows||[],generatedAt:new Date().toISOString()};
    if(window.s2DrainageAuditEnsureForField) await window.s2DrainageAuditEnsureForField(field,from,to);
    context.sentinel2=s1AuditorResolveSentinel2(field,from,to);
    context.observationHash=await s1PdfObservationHash(field);
    setStatus("Preparing Word report for "+record.fieldNo+"…");
    const blob=await s1AuditorBuildDocx(field,record,context);
    s1BackscatterDownload("SageHarvest_dMRV_Sentinel1_"+s1AuditorFieldLabel(record)+"_"+from+"_to_"+to+".docx",blob);
    setStatus("Word report generated for "+record.fieldNo+". "+rawRows.length+" fresh acquisition record(s) included.");
  }catch(error){setStatus("Single-field report generation failed: "+(error?.message||"Unknown error"));}
  finally{if(button)button.disabled=false;}
}

async function s1BackscatterGenerateAuditorReports() {
  const button=document.getElementById("s1AuditorReports");
  const setStatus=message=>{const el=document.getElementById("s1AuditorStatus");if(el)el.textContent=message;};
  if(!window.docx||!window.JSZip){setStatus("Word report libraries did not load. Refresh the page and try again.");return;}
  if(!supabaseClient||!activeCompanyId){setStatus("An authenticated company session is required to generate auditor reports.");return;}
  const fields=s1BackscatterFields();
  if(!fields.length){setStatus("No eligible mapped paddy/rice fields are available.");return;}
  const from=document.getElementById("s1From")?.value||s1BackscatterState.from;
  const to=document.getElementById("s1To")?.value||s1BackscatterState.to;
  const bufferM=0;
  const orbitText=document.getElementById("s1Orbit")?.value||s1BackscatterState.relativeOrbit||"";
  const direction=document.getElementById("s1Direction")?.value||s1BackscatterState.orbitDirection||"AUTO";
  if(!from||!to||from>to){setStatus("Choose a valid acquisition start and end date before generating reports.");return;}
  if((Date.parse(to+"T00:00:00Z")-Date.parse(from+"T00:00:00Z"))/86400000>365){setStatus("The report date range cannot exceed 365 days.");return;}
  if(bufferM!==0){setStatus("This report uses the complete field-boundary polygon.");return;}
  if(button)button.disabled=true;
  setStatus("Retrieving saved observations for "+fields.length+" eligible fields…");
  try{
    const allRows=[];
    const ids=fields.map(f=>String(f.id));
    for(let i=0;i<ids.length;i+=40){
      const batch=ids.slice(i,i+40);
      let offset=0;
      while(true){
        let q=supabaseClient.from("s1_backscatter_observations")
          .select("field_record_id,field_no,acquisition_id,acquired_at,relative_orbit,orbit_direction,vv_db,vh_db,vv_minus_vh_db,pixel_count,buffer_m,center_lat,center_lon,center_method,processing_version,source_metadata")
          .eq("company_id",activeCompanyId).in("field_record_id",batch)
          .gte("acquired_at",from+"T00:00:00.000Z").lte("acquired_at",to+"T23:59:59.999Z")
          .eq("buffer_m",0).eq("processing_version","S1-GRD-GAMMA0-TERRAIN-MEDIAN-KML-POLYGON-1.0").order("acquired_at",{ascending:true}).range(offset,offset+999);
        if(orbitText)q=q.eq("relative_orbit",Number(orbitText));
        if(direction!=="AUTO")q=q.eq("orbit_direction",direction);
        const {data,error}=await q;
        if(error)throw new Error("Could not retrieve observations: "+error.message);
        const page=data||[];allRows.push(...page);
        if(page.length<1000)break;
        offset+=1000;
      }
    }
    const annotations=[];
    for(let i=0;i<ids.length;i+=40){
      const {data,error}=await supabaseClient.from("s1_backscatter_annotations")
        .select("field_record_id,field_no,event_type,event_date,notes,created_at")
        .eq("company_id",activeCompanyId).in("field_record_id",ids.slice(i,i+40))
        .gte("event_date",from).lte("event_date",to).order("event_date",{ascending:true});
      if(error)throw new Error("Could not retrieve field activity annotations: "+error.message);
      annotations.push(...(data||[]));
    }
    const groups=new Map();
    allRows.forEach(row=>{const k=String(row.field_record_id),a=groups.get(k)||[];a.push(row);groups.set(k,a);});
    const generatedAt=new Date().toISOString();
    const context={from,to,bufferM,relativeOrbit:orbitText,orbitDirection:direction,annotations,generatedAt};
    const zip=new window.JSZip();
    let completed=0;
    for(const record of fields){
      const rawRows=(groups.get(String(record.id))||[]).slice().sort((a,b)=>String(a.acquired_at).localeCompare(String(b.acquired_at)));
      const observations=rawRows.map(r=>({
        acquisitionId:r.acquisition_id,date:String(r.acquired_at).slice(0,10),acquiredAt:r.acquired_at,
        relativeOrbit:Number(r.relative_orbit),orbitDirection:r.orbit_direction,
        vvDb:Number(r.vv_db),vhDb:Number(r.vh_db),vvMinusVhDb:Number(r.vv_minus_vh_db),
        pixelCount:Number(r.pixel_count)
      }));
      const pairs=new Map();
      rawRows.forEach(r=>{const k=r.relative_orbit+"|"+r.orbit_direction,a=pairs.get(k)||[];a.push(r);pairs.set(k,a);});
      const chosen=[...pairs.entries()].sort((a,b)=>b[1].length-a[1].length)[0];
      const meta=chosen?.[1]?.[0]||rawRows[0]||{};
      const sourceMeta=meta.source_metadata||{};
      const field={
        fieldId:String(record.id),fieldNo:record.fieldNo,bufferM:0,
        center:{latitude:meta.center_lat===null?null:Number(meta.center_lat),longitude:meta.center_lon===null?null:Number(meta.center_lon),method:meta.center_method||"No saved observation reference"},
        boundaryGeoJSON:sourceMeta.boundary_geojson||null,
        boundary:{boundaryVersionId:sourceMeta.boundary_version_id,fieldCode:sourceMeta.field_code,sourceReference:sourceMeta.source_reference,geometryType:sourceMeta.geometry_type,geometrySrid:sourceMeta.geometry_srid,areaM2:sourceMeta.geometry_area_m2,vertexCount:sourceMeta.geometry_vertex_count},
        observations,rawRows
      };
      setStatus("Building Word report "+(completed+1)+" of "+fields.length+" · "+record.fieldNo+"…");
      context.observationHash=await s1PdfObservationHash(field);
      if(window.s2DrainageAuditEnsureForField) await window.s2DrainageAuditEnsureForField(field,from,to);
    context.sentinel2=s1AuditorResolveSentinel2(field,from,to);
      const blob=await s1AuditorBuildDocx(field,record,context);
      const safe=s1AuditorFieldLabel(record);
      zip.file("Sentinel-1_Auditor_Report_"+safe+".docx",blob);
      completed++;
    }
    setStatus("Packaging "+completed+" field reports into a ZIP file…");
    const archive=await zip.generateAsync({type:"blob",compression:"DEFLATE",compressionOptions:{level:6}});
    s1BackscatterDownload("Sentinel-1_Auditor_Reports_"+from+"_to_"+to+".zip",archive);
    setStatus("Created "+completed+" separate Word reports. Each report includes the available observations for its field, including fields with no matching records or no detected signature.");
  }catch(error){
    setStatus("Report generation failed: "+(error?.message||"Unknown error"));
  }finally{
    if(button)button.disabled=false;
  }
}

function bindS1BackscatterPanel() {
  const panel = document.getElementById("s1BackscatterPanel");
  if (!panel) return;
  panel.querySelectorAll("[data-s1-field]").forEach(input => input.addEventListener("change", () => {
    const id = String(input.dataset.s1Field);
    if (input.checked) {
      s1BackscatterState.selectedIds = [id];
    } else {
      s1BackscatterState.selectedIds = s1BackscatterState.selectedIds.filter(x => x !== id);
    }
    s1BackscatterState.selectionTouched = true;
    s1BackscatterState.savedKey = "";
    s1BackscatterState.result = null;
    s1BackscatterState.annotations = [];
    s1BackscatterState.annotationFieldId = s1BackscatterState.selectedIds[0] || "";
    const count = document.getElementById("s1SelectedCount");
    if (count) count.textContent = s1BackscatterState.selectedIds.length + " of 1 selected";
    if (typeof renderManager === "function") renderManager();
    if (s1BackscatterState.selectedIds.length) s1BackscatterLoadSaved(true);
  }));
  panel.querySelectorAll("[data-s1-value-labels]").forEach(input => input.addEventListener("change", () => {
    s1BackscatterState.showValueLabels = input.checked;
    renderManager();
  }));
  panel.querySelectorAll("[data-s1-metric]").forEach(input => input.addEventListener("change", () => {
    s1BackscatterState[input.dataset.s1Metric] = input.checked;
    renderManager();
  }));
  document.getElementById("s1Run")?.addEventListener("click", async () => {
    const fieldIds = s1BackscatterState.selectedIds.slice();
    const from = document.getElementById("s1From")?.value || "";
    const to = document.getElementById("s1To")?.value || "";
    const bufferM = 0;
    const orbitText = document.getElementById("s1Orbit")?.value || "";
    const orbitDirection = document.getElementById("s1Direction")?.value || "AUTO";
    if (!fieldIds.length) { s1BackscatterState.error = "Select a field with a valid KML or GPS coordinate-walk boundary."; renderManager(); return; }
    const selectedField = s1BackscatterFields().find(field => String(field.id) === String(fieldIds[0]));
    if (!selectedField?.hasBoundary) { s1BackscatterState.error = "No valid KML or GPS coordinate walk is available. Upload a KML or capture the GPS perimeter before satellite extraction."; renderManager(); return; }
    if (!from || !to || !/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) { s1BackscatterState.error = "Enter a valid start date and end date."; renderManager(); return; }
    if (from > to) { s1BackscatterState.error = "The start date must be on or before the end date."; renderManager(); return; }
    if ((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000 > 365) { s1BackscatterState.error = "The selected date range cannot exceed 365 days. Choose a shorter period."; renderManager(); return; }
    s1BackscatterState.from = from; s1BackscatterState.to = to; s1BackscatterState.bufferM = bufferM; s1BackscatterState.savedKey = "";
    s1BackscatterState.relativeOrbit = orbitText; s1BackscatterState.orbitDirection = orbitDirection;
    s1BackscatterState.loadRequestId++;
    s1BackscatterState.loadingSaved = false;
    s1BackscatterState.loading = true; s1BackscatterState.error = ""; s1BackscatterState.result = null;
    renderManager();
    try {
      const { data, error } = await supabaseClient.functions.invoke("drainage-audit-run", {
        body: { fieldIds, from, to, bufferM, relativeOrbit: orbitText ? Number(orbitText) : null,
          orbitDirection: orbitDirection === "AUTO" ? null : orbitDirection }
      });
      if (error) throw new Error(data?.error || error.message || "Backscatter analysis request failed.");
      if (!data?.ok) throw new Error(data?.error || "Backscatter analysis returned no result.");
      s1BackscatterState.result = data;
      window.s1BackscatterState = s1BackscatterState;
      s1BackscatterState.savedKey = s1BackscatterCurrentKey();
      await s1BackscatterLoadAnnotations();
    } catch (error) {
      let detail = "";
      const response = error?.context;
      if (response && typeof response.clone === "function") {
        try {
          const payload = await response.clone().json();
          const fieldErrors = Array.isArray(payload?.details)
            ? payload.details.map(item => [item.fieldNo, item.error].filter(Boolean).join(": ")).join(" | ")
            : "";
          detail = fieldErrors || payload?.error || "";
        } catch (_) { /* retain the original client error if the response is not JSON */ }
      }
      s1BackscatterState.error = detail || error?.message || "Could not generate the Sentinel-1 backscatter trend.";
    } finally {
      s1BackscatterState.loading = false;
      renderManager();
      // Render the panel first so the Sentinel-2 output target exists.
      // Dispatching before renderManager() caused the subsequent panel redraw
      // to erase successfully parsed Sentinel-2 observations.
      if (s1BackscatterState.result?.fields?.length) {
        window.dispatchEvent(new Event("s1-backscatter-result-ready"));
      }
    }
  });
  document.getElementById("s1ExportCsv")?.addEventListener("click", s1BackscatterExportCsv);
  // Resolve report handlers at click time so the unified evidence exporter loaded
  // later in the page can replace the legacy database-backed report functions.
  document.getElementById("s1AuditorSingleReport")?.addEventListener("click", () =>
    window.s1BackscatterGenerateSingleAuditorReport?.());
  document.getElementById("s1AuditorReports")?.addEventListener("click", () =>
    window.s1BackscatterGenerateAuditorReports?.());
  // Drainage Audit requires a fresh provider extraction; do not preload persistent trend observations here.
  document.getElementById("s1ExportPng")?.addEventListener("click", s1BackscatterExportPng);
  document.getElementById("s1AnnotationField")?.addEventListener("change", e => s1BackscatterState.annotationFieldId = e.target.value);
  document.getElementById("s1AnnotationType")?.addEventListener("change", e => s1BackscatterState.annotationType = e.target.value);
  document.getElementById("s1AnnotationDate")?.addEventListener("change", e => s1BackscatterState.annotationDate = e.target.value);
  document.getElementById("s1AnnotationNotes")?.addEventListener("change", e => s1BackscatterState.annotationNotes = e.target.value);
  ["s1From","s1To","s1Buffer","s1Orbit","s1Direction"].forEach(id => {
    document.getElementById(id)?.addEventListener("change", event => {
      if (id === "s1From") s1BackscatterState.from = event.target.value;
      if (id === "s1To") s1BackscatterState.to = event.target.value;
      if (id === "s1Buffer") s1BackscatterState.bufferM = 0;
      if (id === "s1Orbit") s1BackscatterState.relativeOrbit = event.target.value;
      if (id === "s1Direction") s1BackscatterState.orbitDirection = event.target.value;
      s1BackscatterState.savedKey = "";
      s1BackscatterLoadSaved(true);
    });
  });
  document.getElementById("s1SaveAnnotation")?.addEventListener("click", async () => {
    const field = s1BackscatterFields().find(f => String(f.id) === String(s1BackscatterState.annotationFieldId));
    const eventDate = document.getElementById("s1AnnotationDate")?.value || "";
    const eventType = document.getElementById("s1AnnotationType")?.value || "planting";
    const notes = document.getElementById("s1AnnotationNotes")?.value || "";
    if (!field || !/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) { if (typeof notify === "function") notify("Choose a field and valid event date."); return; }
    const { error } = await supabaseClient.from("s1_backscatter_annotations").insert({
      company_id: activeCompanyId, field_record_id: field.id, field_no: field.fieldNo,
      event_type: eventType, event_date: eventDate, notes: notes || null
    });
    if (error) { s1BackscatterState.error = "Could not save marker: " + error.message; renderManager(); return; }
    s1BackscatterState.annotationDate = eventDate; s1BackscatterState.annotationNotes = "";
    try { await s1BackscatterLoadAnnotations(); } catch (e) { s1BackscatterState.error = e.message; }
    renderManager();
    if (typeof notify === "function") notify("Field activity marker saved.");
  });
}
