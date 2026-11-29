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
  function renderObservations(result) {
    const target = document.getElementById("s2DrainageOutput");
    if (!target) return;
    const fmt = value => value == null ? "—" : Number(value).toFixed(4);
    const cards = result.observations.map((row, i) => {
      const date = escapeHtml(row.intervalFrom || row.date) + " – " + escapeHtml(row.intervalTo || "");
      const rows = INDEX_KEYS.map(key => {
        const v = row.indices[key] || {};
        return "<tr><td><b>" + INDEX_LABELS[key] + "</b></td><td>" + fmt(v.mean) +
          "</td><td>" + fmt(v.median) + "</td><td>" + fmt(v.min) + "</td><td>" + fmt(v.max) +
          "</td><td>" + (v.sampleCount ?? "—") + "</td><td>" + (v.noDataCount ?? "—") + "</td></tr>";
      }).join("");
      const sample = Math.max(0, ...Object.values(row.indices).map(v => v.sampleCount || 0));
      const noData = Math.max(0, ...Object.values(row.indices).map(v => v.noDataCount || 0));
      return '<section class="panel satellite-interval-card"><div class="panel-head"><div><p class="eyebrow">SENTINEL-2 OBSERVATION INTERVAL ' +
        (i + 1) + '</p><h3>' + date + '</h3><p class="muted">' + sample +
        ' sampled pixels · ' + noData + ' no-data pixels per index</p></div><span class="status-chip ok">5 indices</span></div>' +
        '<div class="table-wrap"><table><thead><tr><th>Index</th><th>Mean</th><th>Median (P50)</th><th>Min</th><th>Max</th><th>Sample pixels</th><th>No-data</th></tr></thead><tbody>' +
        rows + '</tbody></table></div></section>';
    }).join("");
    target.innerHTML = '<section class="satellite-result-summary"><div class="satellite-result-title"><div><p class="eyebrow">SENTINEL-2 · OPTICAL OBSERVATIONS</p><h3>Vegetation-index statistics</h3><p>Provider: ' +
      escapeHtml(result.provider || "not supplied") + ' · ' + escapeHtml(result.measuredAt || "provider measurement time not supplied") + (result.providerResponseTimestamp ? " · Worker response: " + escapeHtml(result.providerResponseTimestamp) : "") +
      '</p></div><span class="status-chip ok">Indices parsed</span></div><p class="satellite-readonly-note">Read-only provider statistics for the complete imported KML polygon. Not a crop-health diagnosis.</p>' +
      '<div class="satellite-summary-metrics"><div><small>Intervals returned</small><b>' + result.intervalCount +
      '</b></div><div><small>Indices found</small><b>' + result.indicesAvailable.length + ' / 5</b></div><div><small>Geometry pixels</small><b>' +
      (result.geometryPixelCount ?? "—") + '</b></div></div><p class="satellite-readonly-note">Geometry pixels, sampleCount and noDataCount are separate provider-reported fields. They are displayed as supplied and are not assumed to reconcile arithmetically.</p>' + cards +
      '<details><summary>View full Sentinel-2 provider response (JSON)</summary><pre class="satellite-json">' +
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

  window.s2DrainageAuditEnsureForField = async (field,from,to) => {
    const cached=window.s2DrainageAuditState.byFieldId[String(field.fieldId)];
    if(cached && cached.auditRunId && String(cached.from)===String(from) && String(cached.to)===String(to)) return cached;
    throw new Error("No retained unified Sentinel-1 + Sentinel-2 audit run is available for this field and date range. Run a new dual-sensor audit before generating the auditor report.");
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
