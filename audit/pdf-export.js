/* Make the existing run-scoped report action explicit in the SDE interface.
   The report generator already opens the selected run and invokes the browser PDF
   export/print dialog; this file only clarifies the control label and instructions. */
function labelSdePdfActions(root = document) {
  root.querySelectorAll("#audit-run-reports button").forEach((button) => {
    const current = button.textContent.trim();
    if (current.startsWith("Report · ")) {
      button.textContent = current.replace(/^Report · /, "Export PDF · ");
      button.setAttribute("aria-label", current.replace(/^Report · /, "Export PDF for "));
      button.title = "Open this audit run's report and choose Save as PDF in the browser print dialog.";
      button.classList.remove("secondary");
      button.classList.add("primary");
    }
  });
}
function initializeSdePdfActions() {
  const host = document.getElementById("audit-run-reports");
  if (!host) return;
  labelSdePdfActions(host);
  const observer = new MutationObserver(() => labelSdePdfActions(host));
  observer.observe(host, { childList: true, subtree: true, characterData: true });
}
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializeSdePdfActions, { once: true });
} else {
  initializeSdePdfActions();
}
