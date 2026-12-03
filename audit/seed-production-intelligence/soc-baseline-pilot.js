import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "../config.js";

const REQUEST_ID = "fbf09d62-5863-48ed-b1fa-ba94047cfcb3";
const CONFIRMATION = "BALLURE_OPENLANDMAP_BASELINE_2025_CONTROLLED_TEST";

export function initializeSocBaselinePilot({ getAccessToken, refreshAccessToken }) {
  const confirm = document.getElementById("soc-baseline-confirm");
  const run = document.getElementById("soc-baseline-run");
  const status = document.getElementById("soc-baseline-status");
  const result = document.getElementById("soc-baseline-result");
  if (!confirm || !run || !status || !result || run.dataset.initialized === "true") return;
  run.dataset.initialized = "true";
  let busy = false;
  let completed = false;

  const setStatus = (message, isError = false) => {
    status.textContent = message;
    status.classList.toggle("error", isError);
  };
  confirm.addEventListener("change", () => {
    run.disabled = !confirm.checked || busy || completed;
  });
  run.addEventListener("click", async () => {
    if (busy || completed || !confirm.checked) return;
    busy = true;
    run.disabled = true;
    setStatus("Validating the signed-in administrator session…");
    result.textContent = "No baseline result yet.";
    try {
      let accessToken = await getAccessToken();
      const invoke = (token) => fetch(SUPABASE_URL + "/functions/v1/soc-baseline-extract", {
        method: "POST",
        headers: {
          apikey: SUPABASE_PUBLISHABLE_KEY,
          Authorization: "Bearer " + token,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ requestId: REQUEST_ID, confirm: CONFIRMATION })
      });
      setStatus("Administrator session validated. Reading the OpenLandMap 0–30 cm raster and intersecting it with the registered Ballure polygon. Keep this page open…");
      let response = await invoke(accessToken);
      if (response.status === 401) {
        await refreshAccessToken();
        accessToken = await getAccessToken();
        response = await invoke(accessToken);
      }
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !["OK", "ALREADY_EXISTS"].includes(data.status)) {
        throw new Error(data.error || data.message || "SOC baseline extraction returned HTTP " + response.status + ".");
      }
      setStatus(data.status === "ALREADY_EXISTS"
        ? "An existing baseline result was found. No duplicate row was created."
        : data.baseline?.result_status === "PROVISIONAL"
          ? "Baseline extraction and database save completed. Result is provisional, not independently validated."
          : "Extraction saved, but valid coverage is below threshold. No whole-field total was extrapolated.");
      result.textContent = JSON.stringify(data, null, 2);
      completed = true;
      run.textContent = data.status === "ALREADY_EXISTS" ? "Existing baseline found" : "Baseline run completed";
    } catch (error) {
      setStatus(error?.message || "The SOC baseline extraction failed.", true);
      result.textContent = "No credentials are displayed. A failed extraction is not treated as a successful baseline.";
    } finally {
      busy = false;
      run.disabled = !confirm.checked || completed;
    }
  });
}
