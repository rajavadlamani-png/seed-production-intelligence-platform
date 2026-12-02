import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, AUTHORIZED_USER_ID } from "../config.js";

const APP_VERSION = "ANVORA-AUDIT-WORKBENCH-DEV-0.1.0";

const $ = (id) => document.getElementById(id);
const state = {
  accessToken: null, refreshToken: null, user: null,
  mode: "drainage", reportPreference: "combined",
  file: null, parsed: null, fileHash: null, projectId: null, termsAcceptedAt: null,
};

const authHeaders = () => ({
  apikey: SUPABASE_PUBLISHABLE_KEY,
  Authorization: `Bearer ${state.accessToken}`,
});

function message(id, text, error = false) {
  const node = $(id);
  if (!node) return;
  node.textContent = text || "";
  node.classList.toggle("error", error);
}

function safeName(value) {
  return String(value || "boundary.kml").normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 100) || "boundary.kml";
}

function toHex(buffer) {
  return [...new Uint8Array(buffer)].map((value) => value.toString(16).padStart(2, "0")).join("");
}

async function sha256(file) {
  return toHex(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
}

function ringAreaM2(ring) {
  const radius = 6371008.8;
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i], b = ring[i + 1];
    const lonA = Number(a[0]) * Math.PI / 180;
    const lonB = Number(b[0]) * Math.PI / 180;
    const latA = Number(a[1]) * Math.PI / 180;
    const latB = Number(b[1]) * Math.PI / 180;
    sum += (lonB - lonA) * (2 + Math.sin(latA) + Math.sin(latB));
  }
  return Math.abs(sum * radius * radius / 2);
}

function extractKmlMetadata(xml) {
  const first = (selector) => xml.querySelector(selector)?.textContent?.trim() || "";
  const values = {};
  xml.querySelectorAll("Data[name],SimpleData[name]").forEach((node) => {
    const name = (node.getAttribute("name") || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
    const value = node.querySelector("value")?.textContent?.trim() || node.textContent?.trim() || "";
    if (name && value && !values[name]) values[name] = value;
  });
  const documentName = first("Document > name") || first("Folder > name") || "";
  const placemarkName = first("Placemark > name") || "";
  const fieldCode = values.fieldcode || values.fieldid || values.fieldreference || values.fieldref || "";
  const fieldName = values.fieldname || values.fieldlabel || "";
  return { documentName, placemarkName, fieldCode, fieldName, sourceAttributes: values };
}

function parseKml(source) {
  const xml = new DOMParser().parseFromString(source, "application/xml");
  if (xml.querySelector("parsererror")) throw new Error("The selected file is not valid XML/KML.");
  const polygons = [...xml.getElementsByTagNameNS("*", "Polygon")];
  if (!polygons.length) throw new Error("No Polygon geometry was found in the KML.");

  const coordinates = [];
  let vertexCount = 0, areaM2 = 0;
  for (const polygon of polygons) {
    const rings = [...polygon.getElementsByTagNameNS("*", "LinearRing")].map((ring) => {
      const raw = ring.getElementsByTagNameNS("*", "coordinates")[0]?.textContent || "";
      const points = raw.trim().split(/\s+/).filter(Boolean).map((token) => {
        const parts = token.split(",").map(Number);
        if (parts.length < 2 || !Number.isFinite(parts[0]) || !Number.isFinite(parts[1])) {
          throw new Error("KML contains an invalid coordinate.");
        }
        const [lon, lat] = parts;
        if (lon < -180 || lon > 180 || lat < -90 || lat > 90) throw new Error("KML contains coordinates outside WGS84 bounds.");
        return [lon, lat];
      });
      if (points.length < 4) throw new Error("Each KML polygon ring must contain at least four coordinates.");
      const first = points[0], last = points[points.length - 1];
      if (first[0] !== last[0] || first[1] !== last[1]) throw new Error("KML polygon ring is not closed.");
      vertexCount += points.length - 1;
      return points;
    });
    if (!rings.length) throw new Error("A KML polygon has no LinearRing.");
    const outer = ringAreaM2(rings[0]);
    const holes = rings.slice(1).reduce((sum, ring) => sum + ringAreaM2(ring), 0);
    areaM2 += Math.max(0, outer - holes);
    coordinates.push(rings);
  }
  const points = coordinates.flat(2);
  const xs = points.map((point) => point[0]), ys = points.map((point) => point[1]);
  return {
    type: coordinates.length === 1 ? "Polygon" : "MultiPolygon",
    coordinates: coordinates.length === 1 ? coordinates[0] : coordinates,
    bbox: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
    vertexCount, areaM2,
    metadata: extractKmlMetadata(xml),
  };
}

function renderPreview(parsed) {
  const polygons = parsed.type === "Polygon" ? [parsed.coordinates] : parsed.coordinates;
  const points = polygons.flatMap((polygon) => polygon.flatMap((ring) => ring));
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  if (!(maxX > minX && maxY > minY)) throw new Error("The KML polygon has no plottable extent.");
  const W = 760, H = 320, pad = 26;
  const scale = Math.min((W - pad * 2) / (maxX - minX), (H - pad * 2) / (maxY - minY));
  const usedW = (maxX - minX) * scale, usedH = (maxY - minY) * scale;
  const ox = (W - usedW) / 2, oy = (H - usedH) / 2;
  const project = (p) => [ox + (p[0] - minX) * scale, H - oy - (p[1] - minY) * scale];
  const paths = polygons.map((polygon) => polygon.map((ring) => {
    const commands = ring.map((p, i) => {
      const [x, y] = project(p);
      return (i ? "L" : "M") + x.toFixed(2) + " " + y.toFixed(2);
    }).join(" ") + " Z";
    return commands;
  }).join(" ")).map((d) => '<path d="' + d + '"/>').join("");
  $("preview-map").innerHTML = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Preview of the uploaded KML polygon"><rect width="100%" height="100%" fill="#f3f6f2"/><g fill="#b6c9b7" fill-opacity=".4" stroke="#315c43" stroke-width="3" stroke-linejoin="round">' + paths + '</g></svg>';
}

function showKmlPreview(file, parsed, hash) {
  $("kml-preview").classList.remove("hidden");
  $("preview-type").textContent = parsed.type;
  $("preview-vertices").textContent = parsed.vertexCount.toLocaleString("en-IN");
  $("preview-area").textContent = (parsed.areaM2 / 10000).toFixed(4) + " ha (browser approximation)";
  $("preview-hash").textContent = hash;
  const meta = parsed.metadata;
  $("source-metadata").textContent = [
    meta.documentName ? "Document: " + meta.documentName : "",
    meta.placemarkName ? "Placemark: " + meta.placemarkName : "",
    meta.fieldCode ? "Field reference in KML: " + meta.fieldCode : "",
    meta.fieldName ? "Field label in KML: " + meta.fieldName : "",
    "Filename: " + file.name,
  ].filter(Boolean).join(" · ");
  renderPreview(parsed);
}

async function authRequest(path, body) {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
    method: "POST",
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.msg || data.message || data.error_description || "Authentication failed.");
  return data;
}

async function getCurrentUser() {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: authHeaders() });
  if (!response.ok) throw new Error("Session expired. Please sign in again.");
  const user = await response.json();
  if (user?.id !== AUTHORIZED_USER_ID) throw new Error("This account is not authorised for the audit workspace.");
  return user;
}

async function refreshSession() {
  if (!state.refreshToken) throw new Error("Please sign in again.");
  const data = await authRequest("token?grant_type=refresh_token", { refresh_token: state.refreshToken });
  state.accessToken = data.access_token;
  state.refreshToken = data.refresh_token;
  sessionStorage.setItem("sda_session", JSON.stringify({ access_token: state.accessToken, refresh_token: state.refreshToken }));
}

async function apiFetch(url, options = {}) {
  let response = await fetch(url, { ...options, headers: { ...authHeaders(), ...(options.headers || {}) } });
  if (response.status === 401 && state.refreshToken) {
    await refreshSession();
    response = await fetch(url, { ...options, headers: { ...authHeaders(), ...(options.headers || {}) } });
  }
  return response;
}

async function restRequest(path, options = {}) {
  const response = await apiFetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  const body = await response.text();
  if (!response.ok) throw new Error(body || `Database request failed (${response.status}).`);
  return body ? JSON.parse(body) : null;
}

function setSignedIn(user) {
  state.user = user;
  $("selection-panel").classList.add("hidden");
  $("login-panel").classList.add("hidden");
  $("intake-panel").classList.remove("hidden");
  $("signed-in-label").textContent = user.email || "Authorised administrator";
  loadProjects();
}

async function loadProjects() {
  const select = $("project-select");
  select.replaceChildren(new Option("No project linked", ""));
  try {
    const projects = await restRequest("audit_projects?select=id,project_reference,project_name&order=created_at.desc&limit=100");
    for (const project of projects || []) {
      select.append(new Option(project.project_reference + " · " + project.project_name, project.id));
    }
  } catch (error) {
    message("project-message", "Could not load projects: " + error.message, true);
  }
}

function selectedMode() {
  return document.querySelector('input[name="audit-mode"]:checked')?.value || "drainage";
}

function updateSelection() {
  state.mode = selectedMode();
  state.reportPreference = document.querySelector('input[name="report-mode"]:checked')?.value || "combined";
  sessionStorage.setItem("anvora_audit_selection", JSON.stringify({ mode: state.mode, reportPreference: state.reportPreference }));
  $("report-options").classList.toggle("hidden", state.mode !== "both");
  if (state.mode === "drainage") {
    $("selection-message").textContent = "Single Drainage is already operational in the existing workbench. Its report generator remains unchanged.";
  } else if (state.mode === "soc") {
    $("selection-message").textContent = "SOC intake will use the same administrator, project and KML workflow. The SOC analytical pipeline is being built separately.";
  } else {
    $("selection-message").textContent = "Both audits will use the same registered KML. Your report preference is " + (state.reportPreference === "combined" ? "one combined report." : "separate reports.");
  }
}

document.querySelectorAll('input[name="audit-mode"],input[name="report-mode"]').forEach((input) => input.addEventListener("change", updateSelection));

$("continue-to-login").addEventListener("click", async () => {
  $("selection-panel").classList.add("hidden");
  if (state.user) {
    $("intake-panel").classList.remove("hidden");
    await loadProjects();
  } else {
    $("login-panel").classList.remove("hidden");
  }
});

$("back-to-selection").addEventListener("click", () => {
  $("login-panel").classList.add("hidden");
  $("selection-panel").classList.remove("hidden");
});

$("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  message("login-message", "Signing in…");
  try {
    const data = await authRequest("token?grant_type=password", {
      email: $("email").value.trim(), password: $("password").value,
    });
    state.accessToken = data.access_token;
    state.refreshToken = data.refresh_token;
    const user = await getCurrentUser();
    sessionStorage.setItem("sda_session", JSON.stringify({ access_token: state.accessToken, refresh_token: state.refreshToken }));
    setSignedIn(user);
    message("login-message", "");
  } catch (error) {
    state.accessToken = null;
    state.refreshToken = null;
    sessionStorage.removeItem("sda_session");
    message("login-message", error.message, true);
  }
});

$("signout").addEventListener("click", async () => {
  try {
    if (state.accessToken) await fetch(`${SUPABASE_URL}/auth/v1/logout`, { method: "POST", headers: authHeaders() });
  } catch {}
  state.accessToken = null; state.refreshToken = null; state.user = null;
  sessionStorage.removeItem("sda_session");
  $("intake-panel").classList.add("hidden");
  $("completion-panel").classList.add("hidden");
  $("selection-panel").classList.remove("hidden");
});

$("project-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const reference = $("project-reference").value.trim();
  const name = $("project-name").value.trim();
  if (!reference || !name) return;
  try {
    const created = await restRequest("audit_projects", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify([{
        project_reference: reference,
        project_name: name,
        proponent_name: $("project-proponent").value.trim() || null,
        country: "Not specified",
        applicability_status: "NOT_ASSESSED",
        applicability_basis: "SOC methodology and project applicability have not been assessed. No methodology is assigned by this shared intake."
      }]),
    });
    state.projectId = created[0].id;
    $("project-select").value = state.projectId;
    $("project-form").reset();
    message("project-message", "Project " + created[0].project_reference + " registered.");
  } catch (error) {
    message("project-message", error.message, true);
  }
});

$("data-terms-consent").addEventListener("change", () => {
  state.termsAcceptedAt = $("data-terms-consent").checked ? new Date().toISOString() : null;
});
$("kml-file").addEventListener("change", async () => {
  const file = $("kml-file").files?.[0] || null;
  state.file = file; state.parsed = null; state.fileHash = null;
  $("kml-preview").classList.add("hidden");
  $("upload-button").disabled = true;
  if (!file) return;
  try {
    if (!file.name.toLowerCase().endsWith(".kml")) throw new Error("Only original .kml files are accepted. KMZ is not supported.");
    if (file.size > 25 * 1024 * 1024) throw new Error("The KML exceeds the 25 MB intake limit.");
    const parsed = parseKml(await file.text());
    const hash = await sha256(file);
    state.parsed = parsed; state.fileHash = hash;
    showKmlPreview(file, parsed, hash);
    $("upload-button").disabled = false;
    message("upload-message", "KML parsed. Original file is unchanged and ready for registration.");
  } catch (error) {
    message("upload-message", error.message, true);
  }
});

async function registerKml() {
  const file = state.file, parsed = state.parsed, hash = state.fileHash;
  if (!file || !parsed || !hash || !state.user) throw new Error("Sign in and select a valid KML file first.");
  const projectId = $("project-select").value || null;
  const fromKml = parsed.metadata.fieldCode;
  const sourceFieldCode = fromKml ? safeName(fromKml).replace(/\.[^.]+$/, "").toUpperCase() : "";
  const fieldCode = sourceFieldCode && sourceFieldCode !== "BOUNDARY"
    ? sourceFieldCode.slice(0, 100)
    : "KML-" + hash.slice(0, 20).toUpperCase();

  const existingBoundaries = await restRequest(
    "audit_boundaries?source_sha256=eq." + encodeURIComponent(hash) +
    "&select=id,field_id,version_no,original_filename,storage_path&limit=1"
  );
  let field, boundary, boundaryVersion;
  if (existingBoundaries?.length) {
    boundary = existingBoundaries[0];
    const fields = await restRequest("audit_fields?id=eq." + encodeURIComponent(boundary.field_id) + "&select=id,field_code,project_id&limit=1");
    field = fields?.[0];
    if (!field) throw new Error("The KML hash exists, but its field record could not be loaded.");
    if (projectId && field.project_id && field.project_id !== projectId) {
      throw new Error("This KML is already linked to another project. It has not been reassigned.");
    }
    if (projectId && !field.project_id) {
      await restRequest("audit_fields?id=eq." + encodeURIComponent(field.id), {
        method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ project_id: projectId }),
      });
      field.project_id = projectId;
    }
    boundaryVersion = boundary.version_no;
  } else {
    const existingFields = await restRequest(
      "audit_fields?field_code=eq." + encodeURIComponent(fieldCode) + "&select=id,field_code,project_id&limit=1"
    );
    if (existingFields?.length) {
      field = existingFields[0];
      if (projectId && field.project_id && field.project_id !== projectId) {
        throw new Error("This field reference is already linked to another project. It has not been reassigned.");
      }
      if (projectId && !field.project_id) {
        await restRequest("audit_fields?id=eq." + encodeURIComponent(field.id), {
          method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ project_id: projectId }),
        });
        field.project_id = projectId;
      }
    } else {
      const createdFields = await restRequest("audit_fields", {
        method: "POST", headers: { Prefer: "return=representation" },
        body: JSON.stringify([{
          field_code: fieldCode,
          crop: "Not specified",
          country: "Not specified",
          project_id: projectId,
          location_verified_status: "UNABLE_TO_VERIFY",
          is_synthetic: false,
          notes: "Field reference generated from original KML metadata or SHA-256. Full source hash: " + hash + ". No field attributes were manually entered."
        }]),
      });
      field = createdFields[0];
    }

    const versions = await restRequest(
      "audit_boundaries?field_id=eq." + encodeURIComponent(field.id) +
      "&select=id,version_no&order=version_no.desc&limit=1"
    );
    const versionNo = (versions?.[0]?.version_no || 0) + 1;
    const storagePath = field.id + "/boundary-v" + versionNo + "-" + Date.now() + "-" + safeName(file.name);
    const uploadResponse = await apiFetch(
      `${SUPABASE_URL}/storage/v1/object/audit-evidence/${storagePath.split("/").map(encodeURIComponent).join("/")}`,
      { method: "POST", headers: { "Content-Type": file.type || "application/vnd.google-earth.kml+xml", "x-upsert": "false" }, body: file }
    );
    if (!uploadResponse.ok) throw new Error(await uploadResponse.text() || "Private KML storage upload failed. The field reference was retained; retry the KML upload.");
    const createdBoundaries = await restRequest("audit_boundaries", {
      method: "POST", headers: { Prefer: "return=representation" },
      body: JSON.stringify([{
        field_id: field.id,
        version_no: versionNo,
        supersedes_boundary_id: versions?.[0]?.id || null,
        original_filename: file.name,
        storage_path: storagePath,
        source_sha256: hash,
        geometry_geojson: { type: parsed.type, coordinates: parsed.coordinates },
        geometry_bbox: parsed.bbox,
        area_m2: parsed.areaM2,
        vertex_count: parsed.vertexCount,
        geometry_validation: {
          parser: "shared-audit-kml-intake-1.0",
          ring_closed: true,
          browser_geometry_checks: "polygon_ring_structure_and_wgs84_coordinate_bounds_only",
          location_status: "UNABLE_TO_VERIFY",
          browser_preview_area_method: "spherical_ring_area_approximation_non_authoritative",
          source_metadata: parsed.metadata,
          input_mode: "KML_ONLY"
        }
      }]),
    });
    boundary = createdBoundaries[0];
    boundaryVersion = boundary.version_no;
  }
  await restRequest("audit_event_log", {
    method: "POST",
    body: JSON.stringify([{
      event_type: existingBoundaries?.length ? "KML_BOUNDARY_REUSED" : "KML_BOUNDARY_REGISTERED",
      entity_type: "audit_boundary",
      entity_id: boundary.id,
      details: {
        field_code: field.field_code,
        boundary_version: boundaryVersion,
        source_sha256: hash,
        original_filename: file.name,
        kml_source_metadata: parsed.metadata,
        intake_mode: "SHARED_AUDIT_WORKBENCH",
        selected_audits: state.mode,
        report_preference: state.mode === "both" ? state.reportPreference : null,
        app_version: APP_VERSION,
        terms_acceptance: {
          accepted: true,
          policy_version: "2026-12-01",
          accepted_at: state.termsAcceptedAt || new Date().toISOString(),
          accepted_by_user_id: state.user.id,
          accepted_by_email: state.user.email || null,
          acknowledgement: "The authenticated submitter confirmed authority to submit the KML and associated information, accepted the Data Governance, Preservation & Ownership terms, and acknowledged the non-editable, non-withdrawable, non-deletable and non-returnable treatment of registered KML records and Sage Harvest Agro Pvt. Limited ownership of platform-generated outputs."
        }
      }
    }])
  });
  return { field, boundary, boundaryVersion, hash };
}
async function createSocRequest(record) {
  const payload = [{
    project_id: $("project-select").value || record.field.project_id || null,
    field_id: record.field.id,
    boundary_id: record.boundary.id,
    audit_mode: state.mode === "both" ? "BOTH" : "SOC",
    report_preference: state.mode === "both" ? state.reportPreference.toUpperCase() : null,
    status: "INTAKE_COMPLETE",
    source_dataset: "OpenLandMap-soildb",
    source_collection_id: "oc_iso.10694.1995.mg.cm3",
    depth_cm: 30,
    minimum_valid_coverage: 0.95,
    requested_by: state.user.id,
    intake_metadata: {
      source_sha256: record.hash,
      boundary_version: record.boundaryVersion,
      baseline_source_selection: "OpenLandMap-soildb provisional 0-30 cm SOC density",
      model_selection: "RothC candidate; requires input-source and local validation gates",
      user_supplied_field_inputs: ["original_kml_only"]
    }
  }];
  const rows = await restRequest("soc_audit_requests", {
    method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(payload),
  });
  return rows[0];
}

function showCompletion(record, socRequest, socError) {
  $("intake-panel").classList.add("hidden");
  $("completion-panel").classList.remove("hidden");
  $("result-field-code").textContent = record.field.field_code;
  $("result-boundary-version").textContent = "v" + record.boundaryVersion;
  $("result-hash").textContent = record.hash;
  $("result-soc-status").textContent = state.mode === "drainage" ? "Not selected" :
    socRequest ? "Intake complete · " + socRequest.status : "Not registered";
  $("completion-summary").textContent = state.mode === "drainage"
    ? "The KML is preserved. Continue to the existing Single Drainage Workbench."
    : state.mode === "both"
      ? "The KML is preserved for both selected audits. The Single Drainage module can be opened; SOC processing is pending."
      : "The KML is preserved and the SOC request is registered. Baseline processing is not active in this development build.";
  const actions = $("next-actions");
  actions.replaceChildren();
  if (state.mode === "drainage" || state.mode === "both") {
    const link = document.createElement("a");
    link.className = "button primary";
    link.href = "../";
    link.textContent = "Open Single Drainage Workbench";
    actions.append(link);
  }
  if (state.mode === "soc") {
    const note = document.createElement("p");
    note.className = "notice";
    note.textContent = socError
      ? "The KML boundary is safely registered, but the SOC request record could not be created because the SOC database migration is not yet active."
      : "SOC request recorded. OpenLandMap baseline extraction and RothC annual modelling are not executed in this development build.";
    actions.append(note);
  } else if (state.mode === "both") {
    const note = document.createElement("p");
    note.className = "notice";
    note.textContent = socError
      ? "The Single Drainage workflow is available. SOC request registration is pending the SOC database migration."
      : "SOC request recorded. The existing Single Drainage PDF remains available; combined/separate report generation will be enabled after SOC results are available.";
    actions.append(note);
  }
  if (socRequest?.id) {
    const reportLink = document.createElement("a");
    reportLink.className = "button secondary";
    reportLink.href = "reports.html?request_id=" + encodeURIComponent(socRequest.id);
    reportLink.textContent = "Open SOC / combined report centre";
    actions.append(reportLink);
  }
}

$("upload-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!$("data-terms-consent").checked) {
    message("upload-message", "Please accept the KML preservation terms before continuing.", true);
    return;
  }
  const button = $("upload-button");
  button.disabled = true; button.textContent = "Preserving original KML…";
  message("upload-message", "Calculating SHA-256 and registering the original boundary…");
  try {
    const record = await registerKml();
    let socRequest = null, socError = null;
    if (state.mode === "soc" || state.mode === "both") {
      try { socRequest = await createSocRequest(record); }
      catch (error) { socError = error; console.error("SOC request registration pending:", error); }
    }
    sessionStorage.setItem("anvora_audit_context", JSON.stringify({
      mode: state.mode,
      reportPreference: state.mode === "both" ? state.reportPreference : null,
      fieldId: record.field.id,
      boundaryId: record.boundary.id,
      fieldCode: record.field.field_code,
      boundaryVersion: record.boundaryVersion,
      sourceSha256: record.hash,
      socRequestId: socRequest?.id || null
    }));
    showCompletion(record, socRequest, socError);
    message("upload-message", "");
  } catch (error) {
    message("upload-message", error.message, true);
  } finally {
    button.disabled = false; button.textContent = "Preserve KML and continue";
  }
});

async function restoreSession() {
  try {
    const saved = JSON.parse(sessionStorage.getItem("sda_session") || "null");
    if (!saved?.access_token || !saved?.refresh_token) return;
    state.accessToken = saved.access_token; state.refreshToken = saved.refresh_token;
    let user;
    try {
      user = await getCurrentUser();
    } catch (validationError) {
      // An expired access token may still have a valid refresh token.
      await refreshSession();
      user = await getCurrentUser();
    }
    setSignedIn(user);
  } catch {
    sessionStorage.removeItem("sda_session");
    state.accessToken = null; state.refreshToken = null;
  }
}

const savedSelection = JSON.parse(sessionStorage.getItem("anvora_audit_selection") || "null");
if (savedSelection?.mode && ["drainage", "soc", "both"].includes(savedSelection.mode)) {
  const modeInput = document.querySelector('input[name="audit-mode"][value="' + savedSelection.mode + '"]');
  if (modeInput) modeInput.checked = true;
}
if (savedSelection?.reportPreference && ["combined", "separate"].includes(savedSelection.reportPreference)) {
  const reportInput = document.querySelector('input[name="report-mode"][value="' + savedSelection.reportPreference + '"]');
  if (reportInput) reportInput.checked = true;
}
updateSelection();
restoreSession();
