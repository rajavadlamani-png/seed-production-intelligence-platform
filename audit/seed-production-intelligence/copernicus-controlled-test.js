import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "../config.js";

const REQUEST_ID = "fbf09d62-5863-48ed-b1fa-ba94047cfcb3";
const FROM = "2025-01-01";
const TO = "2025-12-31";

export function initializeCopernicusControlledTest({ getAccessToken, refreshAccessToken }) {
  const confirm = document.getElementById("soc-copernicus-confirm");
  const run = document.getElementById("soc-copernicus-run");
  const status = document.getElementById("soc-copernicus-status");
  const result = document.getElementById("soc-copernicus-result");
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
      const invoke = (token) => fetch(`${SUPABASE_URL}/functions/v1/copernicus-ndvi`, {
        method: "POST",
        headers: {
          apikey: SUPABASE_PUBLISHABLE_KEY,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ requestId: REQUEST_ID, from: FROM, to: TO }),
      });

      setStatus("Administrator session validated. Sending the fixed 2025 SOC request…");
      let response = await invoke(accessToken);
      if (response.status === 401) {
        await refreshAccessToken();
        accessToken = await getAccessToken();
        response = await invoke(accessToken);
      }
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || data.message || `Copernicus function returned HTTP ${response.status}.`);

      setStatus("The Copernicus function returned a successful response. Database rows still require independent verification.");
      result.textContent = JSON.stringify({ requestId: REQUEST_ID, period: { from: FROM, to: TO }, functionResponse: data }, null, 2);
      completed = true;
      run.textContent = "Test request completed";
    } catch (error) {
      setStatus(error?.message || "The controlled test failed.", true);
      result.textContent = "No credentials are displayed. Review the status above. No success is claimed.";
    } finally {
      busy = false;
      run.disabled = !confirm.checked || completed;
    }
  });
}
