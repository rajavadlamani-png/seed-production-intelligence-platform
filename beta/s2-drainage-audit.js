/* Sentinel-2 companion extraction for the non-persistent Drainage Audit.
   This intentionally mirrors beta/app.js runCropMonitorSentinel2():
   same Worker endpoint, full Polygon/MultiPolygon geometry + bbox, date window,
   P5D aggregation, cloud filter, resolution, percentiles and response schema.
   Sentinel-2 observations remain in browser memory only. */
(function () {
  const WORKER = "https://seed-intelligence-eo.raja-vadlamani.workers.dev/api/sentinel2";
  const CRS84 = "http://www.opengis.net/def/crs/OGC/1.3/CRS84";
  const INDEX_KEYS = ["ndvi", "ndmi", "ndre", "evi", "savi"];
  const INDEX_LABELS = { ndvi: "NDVI", ndmi: "NDMI", ndre: "NDRE", evi: "EVI", savi: "SAVI" };
  window.s2DrainageAuditState = window.s2DrainageAuditState || { byFieldId: {}, loading: false };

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
    if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(String(value || ""))) throw new Error("The Sentinel-1 date range is unavailable or invalid.");
    return new Date(value + "T00:00:00.000Z").toISOString();
  }
  function dateIsoEnd(value) {
    if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(String(value || ""))) throw new Error("The Sentinel-1 date range is unavailable or invalid.");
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
      measuredAt: body?.measuredAt || body?.timestamp || null,
      from, to, spatialScope: "full_kml_polygon",
      bbox, geometryPixelCount: body?.data?.geometryPixelCount ?? body?.geometryPixelCount ?? null,
      intervalCount: observations.length, indicesAvailable: available,
      observations, rawResponse: body,
      requestedAt: new Date().toISOString(),
      requestContract: "FIELD-APPLICATION-SENTINEL2-P5D-KML-POLYGON-1.0"
    };
  }

  async function load() {
    if (window.s2DrainageAuditState.loading) return;
    const state = window.s1BackscatterState;
    const selectedId = state?.selectedIds?.[0];
    const field = state?.result?.fields?.find(f => String(f.fieldId) === String(selectedId));
    if (!field) { status("Run Sentinel-1 extraction and select a field before requesting Sentinel-2 indices.", true); return; }
    let geometry, bbox;
    try {
      geometry = geometryCoordinates(field.boundaryGeoJSON);
      bbox = bboxOf(geometry);
    } catch (error) { status(error?.message || "The authoritative imported KML polygon is unavailable.", true); return; }

    const from = state?.result?.from || state?.from;
    const to = state?.result?.to || state?.to;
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
    if (button) button.disabled = true;
    window.s2DrainageAuditState.loading = true;
    status("Requesting Sentinel-2 indices using the Field Application KML-polygon request…");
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
      status("Sentinel-2 Worker returned " + response.status + " · " + (result.provider || "provider not supplied") +
        " · " + result.intervalCount + " intervals · " + result.indicesAvailable.length + "/5 indices · full KML polygon.");
    } catch (error) {
      const failed = {
        worker: "seed-intelligence-eo", from, to, spatialScope: "full_kml_polygon",
        error: error?.message || "Sentinel-2 request failed", observations: []
      };
      window.s2DrainageAuditState.byFieldId[String(field.fieldId)] = failed;
      status(failed.error, true);
    } finally {
      window.s2DrainageAuditState.loading = false;
      if (button) button.disabled = false;
    }
  }

  const originalMarkup = window.s1BackscatterPanelMarkup;
  if (typeof originalMarkup === "function") {
    window.s1BackscatterPanelMarkup = function () {
      let html = originalMarkup();
      const controls = '<div class="s1-s2-evidence-control"><button type="button" class="outline" id="s2Load">Run Sentinel-2 indices →</button><p id="s2DrainageStatus" class="muted" aria-live="polite">Uses the same Sentinel-2 Worker request, full imported KML polygon, date range and five-day aggregation as Field Application View.</p></div>';
      html = html.replace(/(<button[^>]*id="s1Run"[^>]*>[\\s\\S]*?<\\/button>)/, '$1' + controls);
      return html;
    };
  }
  document.addEventListener("click", event => {
    if (event.target?.closest?.("#s2Load")) load();
  });
})();
