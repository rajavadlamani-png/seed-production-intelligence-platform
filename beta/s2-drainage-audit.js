/* Sentinel-2 contextual evidence for the non-persistent Drainage Audit.
   The current Worker contract accepts a bounding box, not the authoritative KML polygon.
   Results are therefore explicitly contextual and never represented as KML-polygon statistics. */
(function () {
  const WORKER = "https://seed-intelligence-eo.raja-vadlamani.workers.dev/api/sentinel2";
  window.s2DrainageAuditState = window.s2DrainageAuditState || { byFieldId: {}, loading: false };

  function status(message, error = false) {
    const node = document.getElementById("s2DrainageStatus");
    if (node) { node.textContent = message; node.classList.toggle("s1-error", error); }
  }
  function boundsOf(value, out = [Infinity, Infinity, -Infinity, -Infinity]) {
    if (Array.isArray(value)) {
      if (value.length >= 2 && Number.isFinite(Number(value[0])) && Number.isFinite(Number(value[1])) &&
          typeof value[0] !== "object" && typeof value[1] !== "object") {
        const x = Number(value[0]), y = Number(value[1]);
        out[0] = Math.min(out[0], x); out[1] = Math.min(out[1], y);
        out[2] = Math.max(out[2], x); out[3] = Math.max(out[3], y);
      } else value.forEach(v => boundsOf(v, out));
    } else if (value && typeof value === "object") {
      if (value.type === "Feature") boundsOf(value.geometry, out);
      else if (value.type === "FeatureCollection") (value.features || []).forEach(v => boundsOf(v, out));
      else if (value.coordinates) boundsOf(value.coordinates, out);
      else if (value.geometry) boundsOf(value.geometry, out);
    }
    return out;
  }
  function numeric(source, keys) {
    for (const key of keys) {
      const value = source?.[key];
      if (value !== undefined && value !== null && value !== "" && Number.isFinite(Number(value))) return Number(value);
    }
    return null;
  }
  function normalize(body, from, to) {
    const root = body?.data && !Array.isArray(body.data) ? body.data : body;
    const candidates = [
      body?.observations, body?.results, body?.timeSeries, body?.timeseries, body?.series,
      body?.data?.observations, body?.data?.results, body?.data?.timeSeries, body?.data?.timeseries,
      Array.isArray(body?.data) ? body.data : null,
      root?.statistics?.observations, root?.statistics?.results, root?.statistics?.data
    ];
    let rows = candidates.find(Array.isArray) || [];
    if (!rows.length && root?.indices && Array.isArray(root.indices)) rows = root.indices;
    const observations = rows.map(row => {
      const values = row?.indices || row?.indexValues || row?.statistics || row?.values || row;
      const time = row?.date || row?.acquisitionDate || row?.acquiredAt || row?.timestamp ||
        row?.datetime || row?.interval?.from || row?.timeRange?.from || row?.from || "";
      const date = String(time).slice(0, 10);
      if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(date) || date < from || date > to) return null;
      return {
        date,
        ndvi: numeric(values, ["ndvi", "NDVI"]),
        ndmi: numeric(values, ["ndmi", "NDMI"]),
        ndre: numeric(values, ["ndre", "NDRE"]),
        evi: numeric(values, ["evi", "EVI"]),
        savi: numeric(values, ["savi", "SAVI"]),
        cloudCoverPct: numeric(row, ["cloudCoverPct", "cloud_cover", "cloudCover", "cloud_coverage", "cloudPercentage"]),
        validPixelCount: numeric(row, ["validPixelCount", "valid_pixel_count", "sampleCount", "sample_count"])
      };
    }).filter(Boolean).sort((a,b)=>a.date.localeCompare(b.date));
    return {
      status: body?.status || root?.status || null,
      version: body?.version || root?.version || body?.workerVersion || null,
      worker: "seed-intelligence-eo",
      from, to, spatialScope: "bbox_context_only",
      cloudFiltering: body?.cloudFiltering || body?.cloud_filtering || root?.cloudFiltering || null,
      observations
    };
  }
  async function load() {
    if (window.s2DrainageAuditState.loading) return;
    const field = s1BackscatterState?.result?.fields?.find(f => String(f.fieldId) === String(s1BackscatterState.selectedIds?.[0]));
    if (!field) { status("Run Sentinel-1 extraction and select a field before requesting Sentinel-2 evidence.", true); return; }
    const geometry = field.boundaryGeoJSON;
    if (!geometry) { status("The imported KML geometry is not available in the current extraction result. Sentinel-2 request was not sent.", true); return; }
    const bbox = boundsOf(geometry);
    if (!bbox.every(Number.isFinite) || bbox[0] >= bbox[2] || bbox[1] >= bbox[3]) {
      status("Could not derive a valid bounding box from the imported KML geometry.", true); return;
    }
    const from = s1BackscatterState.result.from || s1BackscatterState.from;
    const to = s1BackscatterState.result.to || s1BackscatterState.to;
    const button = document.getElementById("s2Load");
    if (button) button.disabled = true;
    window.s2DrainageAuditState.loading = true;
    status("Requesting Sentinel-2 contextual indices…");
    try {
      const response = await fetch(WORKER, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({ bbox, from, to })
      });
      const text = await response.text();
      let payload;
      try { payload = text ? JSON.parse(text) : {}; } catch { throw new Error("Sentinel-2 Worker returned a non-JSON response (HTTP " + response.status + ")."); }
      if (!response.ok) throw new Error("Sentinel-2 Worker HTTP " + response.status + ": " + String(payload?.error || payload?.message || "Request failed"));
      if (payload?.status && payload.status !== "OK") throw new Error("Sentinel-2 Worker status: " + payload.status);
      const result = normalize(payload, from, to);
      if (!result.observations.length) {
        const keys = Object.keys(payload || {}).join(", ");
        throw new Error("Worker responded, but no dated NDVI/NDMI/NDRE/EVI/SAVI observations could be normalized. Response keys: " + keys);
      }
      result.bbox = bbox;
      result.requestedAt = new Date().toISOString();
      window.s2DrainageAuditState.byFieldId[String(field.fieldId)] = result;
      status(result.observations.length + " Sentinel-2 contextual observations loaded. Bounding-box scope only; not exact KML-polygon statistics.");
    } catch (error) {
      const failed = { from, to, worker: "seed-intelligence-eo", spatialScope: "bbox_context_only", error: error?.message || "Sentinel-2 request failed", observations: [] };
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
      const controls = '<div class="s1-s2-evidence-control"><button type="button" class="outline" id="s2Load">Load Sentinel-2 contextual evidence</button><p id="s2DrainageStatus" class="muted" aria-live="polite">Optional corroborating optical evidence. Uses the Seed Intelligence EO Worker bounding-box contract.</p></div>';
      html = html.replace(/(<button[^>]*id="s1Run"[^>]*>[\\s\\S]*?<\\/button>)/, '$1' + controls);
      return html;
    };
  }
  document.addEventListener("click", event => {
    if (event.target?.closest?.("#s2Load")) load();
  });
})();
