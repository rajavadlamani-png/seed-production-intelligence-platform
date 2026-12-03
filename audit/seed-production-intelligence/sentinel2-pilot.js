import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "../config.js";

const REQUEST_ID = "fbf09d62-5863-48ed-b1fa-ba94047cfcb3";
const FROM = "2025-01-01";
const TO = "2025-12-31";

export function initializeSocSentinel2Pilot({ getAccessToken, refreshAccessToken }) {
  const confirm = document.getElementById("soc-s2-pilot-confirm");
  const run = document.getElementById("soc-s2-pilot-run");
  const status = document.getElementById("soc-s2-pilot-status");
  const result = document.getElementById("soc-s2-pilot-result");
  if (!confirm || !run || !status || !result || run.dataset.initialized === "true") return;
  run.dataset.initialized = "true";
  let busy = false;
  let completed = false;

  function setStatus(message, isError = false) {
    status.textContent = message;
    status.classList.toggle("error", isError);
  }

  confirm.addEventListener("change", () => {
    run.disabled = !confirm.checked || busy || completed;
  });

  run.addEventListener("click", async () => {
    if (busy || completed || !confirm.checked) return;
    busy = true;
    run.disabled = true;
    setStatus("Validating the signed-in administrator session…");
    result.textContent = "No result yet.";

    try {
      let accessToken = await getAccessToken();
      const invoke = (token) => fetch(`${SUPABASE_URL}/functions/v1/soc-sentinel2-pilot`, {
        method: "POST",
        headers: {
          apikey: SUPABASE_PUBLISHABLE_KEY,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ requestId: REQUEST_ID, from: FROM, to: TO }),
      });

      setStatus("Administrator session validated. Retrieving Sentinel-2 L2A statistics for the fixed Ballure 2025 request…");
      let response = await invoke(accessToken);
      if (response.status === 401) {
        await refreshAccessToken();
        accessToken = await getAccessToken();
        response = await invoke(accessToken);
      }
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.status !== "OK") {
        throw new Error(data.error || data.message || `Sentinel-2 pilot returned HTTP ${response.status}.`);
      }

      setStatus("Sentinel-2 provider response received and pilot observations saved. Independent database verification is still required.");
      result.textContent = JSON.stringify(data, null, 2);
      completed = true;
      run.textContent = "Pilot request completed";
    } catch (error) {
      setStatus(error?.message || "The Sentinel-2 pilot failed.", true);
      result.textContent = "No credentials are displayed. Review the status above. A failed request is not treated as a successful test.";
    } finally {
      busy = false;
      run.disabled = !confirm.checked || completed;
    }
  });
}
