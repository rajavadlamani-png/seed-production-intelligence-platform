import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, AUTHORIZED_USER_ID, APP_VERSION } from "./config.js";

const $ = (id) => document.getElementById(id);
const state = { accessToken: null, refreshToken: null, user: null, parsed: null, file: null };
const authHeaders = () => ({
  apikey: SUPABASE_PUBLISHABLE_KEY,
  Authorization: `Bearer ${state.accessToken}`,
});

function showMessage(id, message, error = false) {
  const node = $(id);
  node.textContent = message;
  node.classList.toggle("error", error);
}

function setSignedIn(user) {
  state.user = user;
  $("login-panel").classList.add("hidden");
  $("workspace").classList.remove("hidden");
  $("signout").classList.remove("hidden");
  $("session-label").textContent = user.email || "Administrator";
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
  if (user?.id !== AUTHORIZED_USER_ID) throw new Error("This account is not authorized for the audit workspace.");
  return user;
}

async function refreshSession() {
  if (!state.refreshToken) throw new Error("Please sign in again.");
  const data = await authRequest("token?grant_type=refresh_token", { refresh_token: state.refreshToken });
  state.accessToken = data.access_token;
  state.refreshToken = data.refresh_token;
  sessionStorage.setItem("sda_session", JSON.stringify({
    access_token: state.accessToken,
    refresh_token: state.refreshToken,
  }));
  return data;
}

async function apiFetch(url, options = {}) {
  let response = await fetch(url, {
    ...options,
    headers: { ...authHeaders(), ...(options.headers || {}) },
  });
  if (response.status === 401 && state.refreshToken) {
    await refreshSession();
    response = await fetch(url, {
      ...options,
      headers: { ...authHeaders(), ...(options.headers || {}) },
    });
  }
  return response;
}

function parseCoordinates(text) {
  const points = text.trim().split(/\s+/).map((token) => {
    const parts = token.split(",").map(Number);
    if (parts.length < 2 || !Number.isFinite(parts[0]) || !Number.isFinite(parts[1])) {
      throw new Error("KML contains an invalid coordinate.");
    }
    const [lon, lat] = parts;
    if (lon < -180 || lon > 180 || lat < -90 || lat > 90) throw new Error("KML coordinate is outside longitude/latitude limits.");
    return [lon, lat];
  });
  if (points.length < 4) throw new Error("A polygon ring must contain at least four coordinates.");
  const first = points[0], last = points[points.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) throw new Error("KML polygon ring is not closed.");
  return points;
}

function ringAreaM2(ring) {
  const radius = 6371008.8;
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [lon1, lat1] = ring[i], [lon2, lat2] = ring[i + 1];
    sum += (lon2 - lon1) * Math.PI / 180 *
      (2 + Math.sin(lat1 * Math.PI / 180) + Math.sin(lat2 * Math.PI / 180));
  }
  return Math.abs(sum * radius * radius / 2);
}

function extractKmlMetadata(xml) {
  const values = {};
  const placemark = xml.getElementsByTagNameNS("*", "Placemark")[0] || null;
  const documentNode = xml.getElementsByTagNameNS("*", "Document")[0] || null;
  const directChildText = (parent, localName) => {
    if (!parent) return "";
    for (const child of [...parent.children]) {
      if (child.localName === localName && child.textContent.trim()) return child.textContent.trim();
    }
    return "";
  };
  const documentName = directChildText(documentNode, "name");
  const placemarkName = directChildText(placemark, "name");
  if (documentName) values.document_name = documentName;
  if (placemarkName) values.placemark_name = placemarkName;

  for (const node of [...xml.getElementsByTagNameNS("*", "SimpleData")]) {
    const key = node.getAttribute("name")?.trim();
    const value = node.textContent.trim();
    if (key && value && values[key] === undefined) values[key] = value;
  }
  for (const node of [...xml.getElementsByTagNameNS("*", "Data")]) {
    const key = node.getAttribute("name")?.trim();
    const valueNode = [...node.children].find((child) => child.localName === "value");
    const value = valueNode?.textContent?.trim() || "";
    if (key && value && values[key] === undefined) values[key] = value;
  }

  return {
    documentName,
    placemarkName,
    fieldName: values.field_name || "",
    featureId: values.fid || "",
    sourceFilename: values.filename || "",
    status: values.status || "",
    attributes: values,
  };
}

function renderKmlMetadata(metadata) {
  const panel = $("kml-source-metadata");
  const rows = $("kml-source-metadata-rows");
  rows.replaceChildren();
  const entries = [
    ["KML document name", metadata.documentName],
    ["Placemark name", metadata.placemarkName],
    ["Field label (source metadata)", metadata.fieldName],
    ["Source feature ID", metadata.featureId],
    ["Source filename attribute", metadata.sourceFilename],
    ["Source status", metadata.status],
  ].filter(([, value]) => value);
  if (!entries.length) {
    const row = document.createElement("div");
    row.className = "metadata-empty";
    row.textContent = "No supported descriptive metadata fields were found. Geometry was parsed separately.";
    rows.append(row);
  } else {
    for (const [label, value] of entries) {
      const row = document.createElement("div");
      row.className = "metadata-row";
      const term = document.createElement("span");
      term.textContent = label;
      const detail = document.createElement("strong");
      detail.textContent = value;
      row.append(term, detail);
      rows.append(row);
    }
  }
  panel.classList.remove("hidden");
}

function parseKml(text) {
  const xml = new DOMParser().parseFromString(text, "application/xml");
  if (xml.querySelector("parsererror")) throw new Error("The selected file is not valid XML/KML.");
  const metadata = extractKmlMetadata(xml);
  const polygons = [...xml.getElementsByTagNameNS("*", "Polygon")];
  if (!polygons.length) throw new Error("No Polygon geometry was found in the KML.");
  const coordinates = [];
  let vertexCount = 0, areaM2 = 0;

  for (const polygon of polygons) {
    const boundaries = [...polygon.getElementsByTagNameNS("*", "LinearRing")];
    if (!boundaries.length) throw new Error("A KML polygon has no LinearRing.");
    const rings = boundaries.map((ring) => {
      const node = ring.getElementsByTagNameNS("*", "coordinates")[0];
      if (!node?.textContent) throw new Error("A KML LinearRing has no coordinates.");
      const coords = parseCoordinates(node.textContent);
      vertexCount += coords.length;
      return coords;
    });
    coordinates.push(rings);
    areaM2 += ringAreaM2(rings[0]);
    for (let i = 1; i < rings.length; i++) areaM2 -= ringAreaM2(rings[i]);
  }

  if (vertexCount > 20000) throw new Error("KML exceeds the 20,000-vertex intake limit.");
  const all = coordinates.flat(2);
  const lons = all.map((p) => p[0]), lats = all.map((p) => p[1]);
  const bbox = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
  if (!(bbox[0] < bbox[2] && bbox[1] < bbox[3])) throw new Error("KML geometry has a degenerate bounding box.");

  return {
    type: polygons.length === 1 ? "Polygon" : "MultiPolygon",
    coordinates: polygons.length === 1 ? coordinates[0] : coordinates,
    bbox,
    vertexCount,
    areaM2: Math.max(0, areaM2),
    polygonCount: polygons.length,
    metadata,
  };
}

async function sha256(file) {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((v) => v.toString(16).padStart(2, "0")).join("");
}

function safeName(value) {
  return value.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 100) || "boundary.kml";
}

function renderPreviewMap(parsed) {
  const polygons = parsed.type === "Polygon" ? [parsed.coordinates] : parsed.coordinates;
  const points = polygons.flatMap((polygon) => polygon.flatMap((ring) => ring))
    .filter((point) => Number.isFinite(point[0]) && Number.isFinite(point[1]));
  if (!points.length) throw new Error("No plottable polygon coordinates were found.");

  const xs = points.map((point) => point[0]);
  const ys = points.map((point) => point[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  if (!(maxX > minX && maxY > minY)) throw new Error("The KML boundary has no plottable extent.");

  const width = 720, height = 420, padding = 34;
  const scale = Math.min(
    (width - 2 * padding) / (maxX - minX),
    (height - 2 * padding) / (maxY - minY)
  );
  const offsetX = (width - (maxX - minX) * scale) / 2;
  const offsetY = (height - (maxY - minY) * scale) / 2;
  const project = (point) => [
    offsetX + (point[0] - minX) * scale,
    height - offsetY - (point[1] - minY) * scale
  ];

  const paths = polygons.map((polygon) => {
    const rings = polygon.map((ring) => ring.map((point, index) => {
      const [x, y] = project(point);
      return (index ? "L" : "M") + x.toFixed(2) + "," + y.toFixed(2);
    }).join(" ") + " Z").join(" ");
    return '<path d="' + rings + '" />';
  }).join("");

  return '<svg class="preview-map-svg" viewBox="0 0 ' + width + " " + height +
    '" role="img" aria-label="KML polygon boundary preview" preserveAspectRatio="xMidYMid meet">' +
    '<g class="preview-map-grid"><path d="M ' + padding + ' ' + (height / 2) + ' H ' + (width - padding) +
    ' M ' + (width / 2) + ' ' + padding + ' V ' + (height - padding) + '"/></g>' +
    '<g class="preview-map-polygons">' + paths + '</g>' +
    '<text x="18" y="24" class="preview-map-north">N ↑</text></svg>';
}

function showPreview(parsed, hash) {
  $("preview-empty").classList.add("hidden");
  $("preview-map").classList.remove("hidden");
  $("preview-map").innerHTML = renderPreviewMap(parsed);
  $("geometry-preview").classList.remove("hidden");
  $("preview-type").textContent = parsed.type;
  $("preview-polygons").textContent = String(parsed.polygonCount);
  $("preview-vertices").textContent = parsed.vertexCount.toLocaleString("en-IN");
  $("preview-area").textContent = `${parsed.areaM2.toLocaleString("en-IN", { maximumFractionDigits: 1 })} m² (approx.)`;
  $("preview-bbox").textContent = parsed.bbox.map((n) => n.toFixed(6)).join(", ");
  $("preview-hash").textContent = hash;
}

$("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  showMessage("login-message", "Signing in…");
  try {
    const data = await authRequest("token?grant_type=password", {
      email: $("email").value.trim(),
      password: $("password").value,
    });
    state.accessToken = data.access_token;
    state.refreshToken = data.refresh_token;
    const user = await getCurrentUser();
    sessionStorage.setItem("sda_session", JSON.stringify({
      access_token: state.accessToken,
      refresh_token: state.refreshToken,
    }));
    setSignedIn(user);
    await loadWorkspaceData();
    showMessage("login-message", "");
  } catch (error) {
    state.accessToken = null;
    state.refreshToken = null;
    sessionStorage.removeItem("sda_session");
    showMessage("login-message", error.message, true);
  }
});

$("signout").addEventListener("click", async () => {
  try {
    if (state.accessToken) {
      await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
        method: "POST",
        headers: authHeaders(),
      });
    }
  } catch {}
  state.accessToken = null;
  state.refreshToken = null;
  state.user = null;
  sessionStorage.removeItem("sda_session");
  $("workspace").classList.add("hidden");
  $("login-panel").classList.remove("hidden");
  $("signout").classList.add("hidden");
  $("session-label").textContent = "Not signed in";
});

$("kml-file").addEventListener("change", async () => {
  const file = $("kml-file").files?.[0];
  state.file = file || null;
  state.parsed = null;
  $("preview-map").classList.add("hidden");
  $("preview-map").replaceChildren();
  $("geometry-preview").classList.add("hidden");
  $("kml-source-metadata").classList.add("hidden");
  $("kml-source-metadata-rows").replaceChildren();
  $("preview-empty").classList.remove("hidden");
  if (!file) return;
  try {
    if (!file.name.toLowerCase().endsWith(".kml")) throw new Error("Only .kml files are accepted in this intake release.");
    if (file.size > 25 * 1024 * 1024) throw new Error("File exceeds the 25 MB browser-intake limit.");
    const text = await file.text();
    const parsed = parseKml(text);
    const hash = await sha256(file);
    state.parsed = parsed;
    showPreview(parsed, hash);
    renderKmlMetadata(parsed.metadata);
    showMessage("upload-message", "KML geometry parsed. Original file is unchanged and ready for upload.");
  } catch (error) {
    showMessage("upload-message", error.message, true);
    $("preview-empty").classList.remove("hidden");
    $("preview-map").classList.add("hidden");
    $("preview-map").replaceChildren();
    $("geometry-preview").classList.add("hidden");
  }
});

async function restRequest(path, options = {}) {
  const response = await apiFetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const text = await response.text();
  if (!response.ok) throw new Error(text || `Database request failed (${response.status}).`);
  return text ? JSON.parse(text) : null;
}

$("upload-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!state.file || !state.parsed || !state.accessToken) {
    showMessage("upload-message", "Sign in and select a valid KML file first.", true);
    return;
  }
  const fieldCode = $("field-code").value.trim();
  if (!fieldCode) {
    showMessage("upload-message", "Field code is required.", true);
    return;
  }
  // Snapshot metadata before asynchronous storage/database requests.
  const fieldMetadata = {
    crop: $("crop").value.trim() || "Paddy",
    village: $("village").value.trim(),
    district: $("district").value.trim(),
    state: $("state").value.trim(),
    isSynthetic: $("synthetic").checked,
  };
  if (!fieldMetadata.village || !fieldMetadata.district || !fieldMetadata.state) {
    showMessage("upload-message", "Village, District and State are required. Please complete all three fields.", true);
    return;
  }

  const button = $("upload-button");
  button.disabled = true;
  button.textContent = "Preserving evidence…";
  showMessage("upload-message", "Calculating source hash and checking field identity…");

  try {
    const fileHash = await sha256(state.file);
    const existing = await restRequest(
      `audit_fields?field_code=eq.${encodeURIComponent(fieldCode)}&select=id,field_code,project_id&limit=1`,
      { method: "GET" }
    );
    const selectedProjectId = $("project-select").value || null;
    let field;
    if (existing?.length) {
      field = existing[0];
      if (selectedProjectId && field.project_id && field.project_id !== selectedProjectId) {
        throw new Error("This field is already linked to a different project. Do not reassign it during KML intake.");
      }
      if (selectedProjectId && !field.project_id) {
        await restRequest(`audit_fields?id=eq.${field.id}`, {
          method: "PATCH",
          headers: { Prefer: "return=minimal" },
          body: JSON.stringify({ project_id: selectedProjectId }),
        });
      }
    } else {
      const created = await restRequest("audit_fields", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify([{
          field_code: fieldCode,
          crop: fieldMetadata.crop,
          village: fieldMetadata.village,
          district: fieldMetadata.district,
          state: fieldMetadata.state,
          country: "India",
          project_id: selectedProjectId,
          location_verified_status: "UNABLE_TO_VERIFY",
          is_synthetic: fieldMetadata.isSynthetic,
        }]),
      });
      field = created[0];
    }

    const duplicate = await restRequest(
      `audit_boundaries?field_id=eq.${field.id}&source_sha256=eq.${fileHash}&select=id&limit=1`,
      { method: "GET" }
    );
    if (duplicate?.length) throw new Error("This exact KML file has already been registered for this field.");

    const versions = await restRequest(
      `audit_boundaries?field_id=eq.${field.id}&select=id,version_no&order=version_no.desc&limit=1`,
      { method: "GET" }
    );
    const versionNo = (versions?.[0]?.version_no || 0) + 1;
    const storagePath = `${field.id}/boundary-v${versionNo}-${Date.now()}-${safeName(state.file.name)}`;

    const uploadResponse = await apiFetch(
      `${SUPABASE_URL}/storage/v1/object/audit-evidence/${storagePath.split("/").map(encodeURIComponent).join("/")}`,
      {
        method: "POST",
        headers: {
          "Content-Type": state.file.type || "application/vnd.google-earth.kml+xml",
          "x-upsert": "false",
        },
        body: state.file,
      }
    );
    if (!uploadResponse.ok) throw new Error(await uploadResponse.text() || "Private evidence upload failed.");

    const boundary = await restRequest("audit_boundaries", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify([{
        field_id: field.id,
        version_no: versionNo,
        supersedes_boundary_id: versions?.[0]?.id || null,
        original_filename: state.file.name,
        storage_path: storagePath,
        source_sha256: fileHash,
        geometry_geojson: { type: state.parsed.type, coordinates: state.parsed.coordinates },
        geometry_bbox: state.parsed.bbox,
        area_m2: state.parsed.areaM2,
        vertex_count: state.parsed.vertexCount,
        geometry_validation: {
          parser: "browser-domparser-kml-intake-0.1",
          ring_closed: true,
          geometry_validity: "structural_checks_only_not_topological_validation",
          location_status: "UNABLE_TO_VERIFY",
          area_method: "spherical_ring_area_approximation",
          source_metadata: state.parsed.metadata,
        },
      }]),
    });

    await restRequest("audit_event_log", {
      method: "POST",
      body: JSON.stringify([{
        event_type: "KML_BOUNDARY_REGISTERED",
        entity_type: "audit_boundary",
        entity_id: boundary[0].id,
        details: {
          field_code: fieldCode,
          boundary_version: versionNo,
          source_sha256: fileHash,
          original_filename: state.file.name,
          kml_source_metadata: state.parsed.metadata,
          app_version: APP_VERSION,
        },
      }]),
    });

    showMessage("upload-message", `Successfully preserved original KML and registered boundary version ${versionNo}. Location remains UNABLE TO VERIFY.`);
    await loadRegisteredFields();
    $("upload-form").reset();
    $("field-code").value = fieldCode;
    $("crop").value = "Paddy";
    state.file = null;
    state.parsed = null;
    $("preview-empty").classList.remove("hidden");
    $("preview-map").classList.add("hidden");
    $("preview-map").replaceChildren();
    $("geometry-preview").classList.add("hidden");
  } catch (error) {
    showMessage("upload-message", error.message, true);
  } finally {
    button.disabled = false;
    button.textContent = "Preserve and register KML";
  }
});

$("project-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const projectReference = $("project-reference").value.trim();
  const projectName = $("project-name").value.trim();
  if (!projectReference || !projectName) {
    showMessage("project-message", "Project reference and name are required.", true);
    return;
  }
  try {
    const methodology = await restRequest(
      "audit_methodology_refs?methodology_id=eq.VM0051&methodology_version=eq.1.1&select=id&limit=1"
    );
    const result = await restRequest("audit_projects", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify([{
        project_reference: projectReference,
        project_name: projectName,
        proponent_name: $("project-proponent").value.trim() || null,
        country: "India",
        project_start_date: $("project-start-date").value || null,
        methodology_ref_id: methodology?.[0]?.id || null,
        vvb_name: $("project-vvb").value.trim() || null,
        applicability_status: "NOT_ASSESSED",
        applicability_basis: "VM0051 v1.1 is a reference only. VCS template transition and project applicability require project documents and VVB review."
      }]),
    });
    showMessage("project-message", `Project reference ${result[0].project_reference} registered. Methodology applicability remains NOT_ASSESSED.`);
    $("project-form").reset();
    await loadProjects();
  } catch (error) {
    showMessage("project-message", error.message, true);
  }
});



async function generateAuditEvidenceReport(run,field,boundary){
  const reportWindow=window.open("","_blank");
  if(!reportWindow){showMessage("audit-run-message","Report window blocked. Allow pop-ups and try again.",true);return;}
  try{
    const observations=await restRequest("audit_observations?run_id=eq."+encodeURIComponent(run.id)+"&select=sensor,acquisition_key,product_name,provider,acquired_at,aggregation_start,aggregation_end,platform,relative_orbit,orbit_direction,vv_median_db,vh_median_db,vv_iqr_db,vh_iqr_db,indices,valid_pixel_count,no_data_pixel_count,valid_pixel_fraction,quality_flags,raw_response_path,raw_response_sha256,provider_metadata,processing_version&order=acquired_at.asc&limit=2000");
    observations.sort((a,b)=>String(a.acquired_at||a.aggregation_start||"").localeCompare(String(b.acquired_at||b.aggregation_start||"")));
    const s1=observations.filter(x=>x.sensor==="S1"),s2=observations.filter(x=>x.sensor==="S2"),summary=run.summary||{};
    const esc=escapeHtml;
    const fmt=v=>v===null||v===undefined||!Number.isFinite(Number(v))?"—":Number(v).toFixed(4);
    const date=v=>v?new Date(v).toISOString().slice(0,10):"Not supplied";
    const generated=new Date().toISOString();
    const reportRef="SH-dMRV-"+generated.slice(0,10).replaceAll("-","")+"-"+String(field.field_code||"FIELD").replace(/[^A-Za-z0-9-]/g,"").slice(0,24)+"-"+String(run.id).slice(0,8).toUpperCase();
    const observationHash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(observations))).then(b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join(""));
    const table=(headers,rows)=>"<div class='table-wrap'><table><thead><tr>"+headers.map(x=>"<th>"+esc(x)+"</th>").join("")+"</tr></thead><tbody>"+(rows.length?rows.map(r=>"<tr>"+r.map(x=>"<td>"+esc(x??"—")+"</td>").join("")+"</tr>").join(""):"<tr><td colspan='"+headers.length+"'>No records available for this run.</td></tr>")+"</tbody></table></div>";
    const polygonSvg=()=>{
      const g=boundary?.geometry_geojson;if(!g||!["Polygon","MultiPolygon"].includes(g.type))return "<p class='muted'>Registered polygon geometry is not available in the report query. No substitute point buffer is drawn.</p>";
      const polys=g.type==="Polygon"?[g.coordinates]:g.coordinates,pts=polys.flat(2).filter(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]));
      if(!pts.length)return "<p class='muted'>No plottable polygon coordinates were retained.</p>";
      const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys),w=900,h=430,pad=35,scale=Math.min((w-2*pad)/(maxX-minX||1),(h-2*pad)/(maxY-minY||1)),ox=(w-(maxX-minX)*scale)/2,oy=(h-(maxY-minY)*scale)/2;
      const path=polys.map(poly=>poly.map(r=>r.map((p,i)=>((i?"L":"M")+(ox+(p[0]-minX)*scale).toFixed(1)+","+(h-oy-(p[1]-minY)*scale).toFixed(1))).join(" ")+" Z").join(" ")).join(" ");
      return "<svg viewBox='0 0 "+w+" "+h+"' role='img' aria-label='Registered field polygon'><rect width='100%' height='100%' fill='#f5f7f4'/><path d='"+path+"' fill='#e6c56a' fill-opacity='.38' stroke='#b58a2b' stroke-width='3' fill-rule='evenodd'/><text x='22' y='28' fill='#52645a' font-size='14'>Registered KML polygon · geometry only · no basemap</text><text x='22' y='"+(h-18)+"' fill='#52645a' font-size='12'>Not a cadastral survey</text></svg>";
    };
    const s1Chart=()=>{
      if(!s1.length)return "<p class='muted'>No Sentinel-1 acquisitions were saved in this run.</p>";
      const w=1000,h=390,left=75,right=965,dates=s1.map(o=>Date.parse(o.acquired_at)),min=Math.min(...dates),max=Math.max(...dates),series=[["VV (dB)","vv_median_db","#2563a6"],["VH (dB)","vh_median_db","#167c68"],["VV−VH (dB)","diff","#a45b20"]];
      return "<svg viewBox='0 0 "+w+" "+h+"' role='img' aria-label='Sentinel-1 backscatter time series'>"+series.map((z,k)=>{const y0=25+k*120,vals=s1.map(o=>z[1]==="diff"?Number(o.vv_median_db)-Number(o.vh_median_db):Number(o[z[1]])),valid=vals.map((v,i)=>({v,i})).filter(x=>Number.isFinite(x.v)),lo=Math.min(...valid.map(x=>x.v)),hi=Math.max(...valid.map(x=>x.v)),x=i=>left+(dates[i]-min)/(max-min||1)*(right-left),y=v=>y0+80-(v-lo)/(hi-lo||1)*58,poly=valid.map(q=>x(q.i)+","+y(q.v)).join(" ");return "<text x='12' y='"+(y0+14)+"' font-size='14' font-weight='700' fill='"+z[2]+"'>"+z[0]+"</text><line x1='"+left+"' y1='"+(y0+80)+"' x2='"+right+"' y2='"+(y0+80)+"' stroke='#cbd5ce'/><polyline points='"+poly+"' fill='none' stroke='"+z[2]+"' stroke-width='3'/>"+valid.map(q=>"<circle cx='"+x(q.i)+"' cy='"+y(q.v)+"' r='4' fill='"+z[2]+"'><title>"+date(s1[q.i].acquired_at)+" · "+q.v.toFixed(3)+"</title></circle>").join("")+valid.map(q=>"<text x='"+x(q.i)+"' y='"+(y0+101)+"' font-size='10' text-anchor='middle' fill='#52645a'>"+date(s1[q.i].acquired_at).slice(5)+"</text>").join("");}).join("")+"</svg><p class='muted'>Actual acquisition dates only; gaps are not interpolated. No drainage transition is inferred in this validation-only report.</p>";
    };
    const indexKeys=["ndvi","ndmi","ndre","evi","savi"],indexLabels={ndvi:"NDVI",ndmi:"NDMI",ndre:"NDRE",evi:"EVI",savi:"SAVI"};
    const s2Charts=()=>{
      if(!s2.length)return "<p class='muted'>No Sentinel-2 composites were saved in this run.</p>";
      return "<div class='chart-grid'>"+indexKeys.map(k=>{const vals=s2.map(o=>({d:o.aggregation_start,v:Number(o.indices?.[k]?.mean),m:Number(o.indices?.[k]?.median)})).filter(x=>Number.isFinite(x.v)),w=460,h=185,l=36,r=445,t=32,b=145;if(!vals.length)return "<div class='chart'><b>"+indexLabels[k]+"</b><p>No valid statistics</p></div>";const ds=vals.map(x=>Date.parse(x.d)),mn=Math.min(...ds),mx=Math.max(...ds),all=vals.flatMap(x=>[x.v,x.m]).filter(Number.isFinite),lo=Math.min(...all),hi=Math.max(...all),x=i=>l+(Date.parse(vals[i].d)-mn)/(mx-mn||1)*(r-l),y=v=>b-(v-lo)/(hi-lo||1)*(b-t),line=key=>vals.filter(x=>Number.isFinite(x[key])).map((v,i)=>x(i)+","+y(v[key])).join(" ");return "<div class='chart'><b>"+indexLabels[k]+" · mean / median</b><svg viewBox='0 0 "+w+" "+h+"'><line x1='"+l+"' y1='"+b+"' x2='"+r+"' y2='"+b+"' stroke='#cbd5ce'/><polyline points='"+line("v")+"' fill='none' stroke='#167c68' stroke-width='2.5'/> <polyline points='"+line("m")+"' fill='none' stroke='#167c68' stroke-dasharray='5 4' stroke-width='2' opacity='.65'/>"+vals.map((v,i)=>"<circle cx='"+x(i)+"' cy='"+y(v.v)+"' r='3' fill='#167c68'/>").join("")+vals.map((v,i)=>"<text x='"+x(i)+"' y='"+(b+17)+"' text-anchor='middle' font-size='9' fill='#52645a'>"+date(v.d).slice(5)+"</text>").join("")+"</svg></div>";}).join("")+"</div>";
    };
    const s2Rows=s2.map(o=>{const v=o.indices||{},n=k=>v[k]||{},pm=o.provider_metadata||{};return [String(date(o.aggregation_start))+" to "+String(date(o.aggregation_end)),...indexKeys.flatMap(k=>[fmt(n(k).mean),fmt(n(k).median)]),pm.sample_count??pm.sampleCount??"Not supplied",pm.no_data_count??pm.noDataCount??"Not supplied",pm.geometry_pixel_count??pm.geometryPixelCount??"Not supplied",Array.isArray(o.quality_flags)?o.quality_flags.join(", "):""];});
    const s1Rows=s1.map(o=>[date(o.acquired_at),o.relative_orbit??"—",o.orbit_direction??"—",fmt(o.vv_median_db),fmt(o.vh_median_db),fmt(Number(o.vv_median_db)-Number(o.vh_median_db)),o.valid_pixel_count??"—",o.provider_metadata?.geometry_pixel_count??o.provider_metadata?.geometryPixelCount??"—",o.raw_response_sha256||"Not recorded"]);
    const runStatus=String(run.status||"unknown").toUpperCase();
    const s2Gaps=s2.slice(1).map((o,i)=>{const prev=s2[i],days=Math.round((Date.parse(o.aggregation_start)-Date.parse(prev.aggregation_end))/86400000);return [date(prev.aggregation_end),date(o.aggregation_start),days+" days"];}).filter(x=>Number(x[2].split(" ")[0])>0);
    const html="<!doctype html><html><head><meta charset='utf-8'><title>"+esc(reportRef)+"</title><style>"+
      "@page{size:A4 landscape;margin:13mm 12mm 15mm}*{box-sizing:border-box}body{font:10px/1.45 Arial,sans-serif;color:#202939;max-width:1500px;margin:20px auto;padding:0 20px}h1,h2{font-family:Georgia,serif;color:#1f5135}h1{font-size:22px;margin:4px 0}h2{font-size:15px;margin:22px 0 8px;border-bottom:1px solid #dce5df;padding-bottom:4px}h3{font-size:12px;color:#1f5135}.brand{text-align:center;color:#1f5135;font-weight:700;letter-spacing:.5px}.subtitle{text-align:center;font-weight:700;margin:5px 0 15px}.muted{color:#66736b}.small{font-size:9px}.finding{font-size:13px;color:#a45b20;font-weight:700}.warning{background:#fff7e9;border:1px solid #e4d2aa;padding:10px;margin:12px 0}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:7px}.item{border:1px solid #dce5df;padding:8px;overflow-wrap:anywhere}.label{font-size:8px;color:#66736b;text-transform:uppercase}.value{font-weight:700}.table-wrap{overflow:visible;margin:6px 0 12px}table{width:100%;border-collapse:collapse;table-layout:fixed}td,th{border:1px solid #cbd5ce;padding:4px;text-align:left;vertical-align:top;font-size:8px;overflow-wrap:anywhere}th{background:#eaf0eb;color:#1f5135}.hash{font-family:monospace;word-break:break-all}.chart-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.chart{border:1px solid #dce5df;border-radius:6px;padding:6px;break-inside:avoid}.chart svg{width:100%;height:auto}.map svg{width:100%;max-height:420px}.section{break-inside:avoid}.page-break{break-before:page}.foot{border-top:1px solid #dce5df;margin-top:20px;padding-top:8px;color:#66736b}.signature{height:32px;border-bottom:1px solid #999}.no-print{margin:16px 0}@media print{body{margin:0;padding:0}.no-print{display:none}h2{break-after:avoid}.table-wrap{break-inside:auto}tr{break-inside:avoid}}"+
      "</style></head><body><div class='brand'>SAGE HARVEST · SEED PRODUCTION INTELLIGENCE</div><div class='subtitle'>dMRV – Multi-sensor Satellite Evidence for Drainage Event Screening</div><h1>FIELD AUDIT EVIDENCE REPORT · "+esc(field.field_code)+"</h1><p class='brand'>dMRV CONCEPT & FRAMEWORK ORIGINATOR: RAJA VADLAMANI</p><p>Intellectual property attribution: Original dMRV concept, framework, analytical methodology and report architecture attributed to Raja Vadlamani. See the Intellectual Property and Attribution Notice at the end of this report.</p><p><b>Report reference:</b> "+esc(reportRef)+"<br><b>Generated:</b> "+esc(generated)+" UTC<br><b>Observation-data SHA-256:</b> <span class='hash'>"+observationHash+"</span><br><b>Workspace:</b> Authenticated SDE company-scoped evidence extraction</p>"+
      "<h2>1. Executive summary and field identification</h2><p class='finding'>Finding: Screening interpretation not performed in SDE validation-only workflow</p><p>Scientific status: VALIDATION ONLY · No drainage event determination is made.</p><div class='warning'><b>Interpretation status: NOT PERFORMED.</b> This report reproduces extracted satellite evidence and provenance. It does not classify drainage, infer soil moisture, establish farmer action, or assess methodology compliance. Candidate-event screening remains disabled pending independent model validation.</div><div class='grid'>"+
      [["Field reference",field.field_code],["Crop",field.crop],["Run ID",run.id],["Monitoring period",(run.monitoring_start||"—")+" to "+(run.monitoring_end||"—")],["Boundary version",boundary?.version_no??summary.boundary_version??"Not recorded"],["Boundary SHA-256",boundary?.source_sha256??summary.boundary_sha256??"Not recorded"],["Run status",runStatus],["Sentinel-1 observations",s1.length],["Sentinel-2 P5D composites",s2.length]].map(x=>"<div class='item'><div class='label'>"+esc(x[0])+"</div><div class='value'>"+esc(x[1])+"</div></div>").join("")+"</div>"+
      "<h2>2. Geospatial field identification and observation footprint</h2><div class='map'>"+polygonSvg()+"</div><p>Extraction footprint: complete registered KML polygon. The point-on-surface is a reference only and is not used as an extraction buffer. This report displays the retained polygon geometry without substituting an unverified basemap or cadastral layer.</p>"+table(["Geospatial evidence","Recorded value"],[["Geometry type",boundary?.geometry_geojson?.type||"Not retained"],["Boundary version",boundary?.version_no??"Not recorded"],["Area",boundary?.area_m2?Number(boundary.area_m2).toLocaleString("en-IN")+" m²":"Not recorded"],["Vertices",boundary?.vertex_count??"Not recorded"],["Original KML",boundary?.original_filename||"Not recorded"],["Boundary source SHA-256",boundary?.source_sha256||"Not recorded"],["Location verification",field.location_verified_status||"UNABLE_TO_VERIFY"]])+
      "<h2>3. Satellite observation graphs</h2><h3>Sentinel-1 · VV, VH and VV−VH backscatter</h3>"+s1Chart()+
      "<h2>3A. Sentinel-2 complementary optical evidence</h2><p>Sentinel-2 values are five-day aggregation composites (P5D). Interval start and end dates are not individual scene acquisition timestamps. Provider sampleCount, noDataCount and geometryPixelCount are retained as separate fields and are not assumed to reconcile arithmetically.</p>"+s2Charts()+table(["Observation interval (UTC)","NDVI mean","NDVI P50","NDMI mean","NDMI P50","NDRE mean","NDRE P50","EVI mean","EVI P50","SAVI mean","SAVI P50","Sample count","No-data count","Geometry pixels","Quality flags"],s2Rows)+
      "<h2>3B. Sentinel-2 trend takeaways and relationship to candidate events</h2><p>Trend interpretation: NOT PERFORMED. The SDE run stores optical statistics but does not apply the Beta drainage screening logic. Missing intervals are not interpolated. No relationship to a candidate drainage event is asserted.</p>"+
      "<h2>4. Integrated evidence synthesis and preliminary screening conclusion</h2><p>Sentinel-1 extraction saved "+s1.length+" acquisition-level observation(s); Sentinel-2 extraction saved "+s2.length+" P5D interval(s). These are complementary sensor records. No integrated event screening or event attribution was performed in this SDE run. Independent water-management logs, field registers, geotagged photographs and auditor field checks are required before any compliance conclusion.</p>"+
      "<h2>5. Interpretation and screening findings</h2><p><b>Not performed.</b> The current SDE model configuration is validation-only and is not a locally calibrated drainage classifier. No candidate transition, dry-like interval, drainage date or confidence level is assigned by this report.</p>"+
      "<h2>5A. Complete extracted Sentinel-1 observation records</h2><p>Field-level median backscatter statistics; these are not original full-resolution Sentinel-1 GRD raster pixels.</p>"+table(["Acquired at (UTC)","Orbit","Pass","VV dB","VH dB","VV−VH dB","Valid pixels","Geometry pixels","Raw response SHA-256"],s1Rows)+
      "<h2>5B. Complete extracted Sentinel-2 observation records</h2>"+table(["Interval start (UTC)","Interval end (UTC)","NDVI mean / P50","NDMI mean / P50","NDRE mean / P50","EVI mean / P50","SAVI mean / P50","Valid pixels","No-data pixels","Quality flags"],s2.map(o=>{const v=o.indices||{},pm=o.provider_metadata||{};return [date(o.aggregation_start),date(o.aggregation_end),...indexKeys.map(k=>fmt(v[k]?.mean)+" / "+fmt(v[k]?.median)),o.valid_pixel_count??"Not reported",o.no_data_pixel_count??"Not reported",(o.quality_flags||[]).join(", ")];}))+
      "<h2>6. Reference bands and classification rule</h2><p>Indicative paired reference bands from the Beta dMRV framework are shown for methodological context only. They have not been calibrated or applied by this SDE validation-only run; no observation is classified against them.</p>"+table(["Reference label","VV range (dB)","VH range (dB)"],[["Open / potentially flooded","−18 to −15","−24 to −21"],["Dry-like bare-soil signature","−16 to −13","−22 to −19"],["Wet / potentially saturated soil","−12 to −8","−18 to −15"],["Vegetation-influenced rice signature","−10 to −6","−16 to −12"]])+
      "<h2>7. Field activity annotations</h2><p>No SDE field-activity annotation source is currently connected to this report. Planting, drainage and harvest actions are therefore unavailable here and are not inferred from satellite data.</p>"+
      "<h2>8. Processing and evidence provenance</h2>"+table(["Parameter","Value"],[["Report reference",reportRef],["Audit run ID",run.id],["Run status",run.status],["Audit requested at (UTC)",run.requested_at||"Not supplied"],["Audit completed at (UTC)",run.completed_at||"Not supplied"],["Monitoring period",(run.monitoring_start||"—")+" to "+(run.monitoring_end||"—")],["Boundary version",boundary?.version_no??summary.boundary_version??"Not recorded"],["Boundary SHA-256",boundary?.source_sha256??summary.boundary_sha256??"Not recorded"],["Configuration SHA-256",summary.config_sha256||"Not supplied"],["S1 processing version",s1[0]?.processing_version||summary.processing_version||"Not supplied"],["S1 raw response hashes",[...new Set(s1.map(o=>o.raw_response_sha256).filter(Boolean))].join("; ")||"Not retained"],["S2 raw response hashes",[...new Set(s2.map(o=>o.raw_response_sha256).filter(Boolean))].join("; ")||"Not retained"],["S1 raw evidence paths",[...new Set(s1.map(o=>o.raw_response_path).filter(Boolean))].join("; ")||"Not retained"],["S2 raw evidence paths",[...new Set(s2.map(o=>o.raw_response_path).filter(Boolean))].join("; ")||"Not retained"],["Observation-data SHA-256",observationHash],["Extraction footprint","Complete registered KML polygon"],["Export timestamp (UTC)",generated]])+
      "<h2>9. Limitations and auditor notes</h2><ul><li>This report contains field-level summary observations; it does not embed original Sentinel-1 GRD scenes or per-pixel raster measurements.</li><li>Sentinel-1 backscatter is not a direct soil-moisture measurement and does not prove drainage or farmer action.</li><li>Sentinel-2 P5D interval dates are aggregation windows, not individual acquisition timestamps.</li><li>Cloud, cloud shadow, haze, phenology, surface roughness, incidence geometry and mixed pixels can affect the observed statistics.</li><li>Missing acquisitions and aggregation intervals are genuine evidence gaps; no daily interpolation is applied.</li><li>Provider geometryPixelCount, sampleCount and noDataCount are separate metadata fields and must not be treated as interchangeable.</li><li>Reference bands are indicative and have not been locally calibrated for this field, crop stage, soil type or incidence geometry.</li><li>No drainage event, soil dryness, farmer action, methodology compliance or carbon-credit eligibility is established by this report.</li></ul>"+
      "<h2>10. Data completeness and evidence quality review</h2><p>This is a completeness checklist, not an accuracy score, certification or validation result.</p>"+table(["Evidence dimension","Observed result","Review indicator"],[["Sentinel-1 observations",s1.length,"Available"],["Sentinel-2 P5D composites",s2.length,"Available"],["S1 acquisition date range",s1.length?date(s1[0].acquired_at)+" to "+date(s1[s1.length-1].acquired_at):"No observations","Actual acquisition dates"],["S2 interval range",s2.length?date(s2[0].aggregation_start)+" to "+date(s2[s2.length-1].aggregation_end):"No composites","P5D aggregation windows"],["S1 unique acquisition keys",new Set(s1.map(o=>o.acquisition_key)).size,"Check against saved row count"],["S2 unique intervals",new Set(s2.map(o=>String(o.aggregation_start)+"|"+String(o.aggregation_end))).size,"Check against saved row count"],["Quality flags",observations.reduce((n,o)=>n+(o.quality_flags||[]).length,0),"Review flagged observations"],["Largest S2 interval gap",s2Gaps.length?Math.max(...s2Gaps.map(x=>Number(x[2].split(" ")[0])))+" days":"Not calculable","Inspect temporal continuity"],["Boundary geometry",boundary?.geometry_geojson?.type||"Not available","Registered geometry only"],["Scientific interpretation","NOT PERFORMED","VALIDATION ONLY"]])+
      "<div class='page-break'></div><h2>11. Independent auditor verification and review record</h2><p>To be completed by the reviewing auditor. This page is not completed or approved by Sage Harvest Agro.</p>"+table(["Verification item","Auditor entry"],[["Auditor / organisation","____________________________________________"],["Auditor designation","____________________________________________"],["Review date","____________________________________________"],["Field visit date (if applicable)","____________________________________________"],["Field / farmer identity checked","☐ Yes  ☐ No  ☐ Not checked"],["GPS boundary / coordinates checked","☐ Yes  ☐ No  ☐ Not checked"],["Ground records reviewed","☐ Water-management log  ☐ Field register  ☐ Geotagged photos  ☐ Farmer statement"],["Satellite evidence reviewed","☐ Sentinel-1 dates / VV / VH  ☐ Sentinel-2 indices  ☐ Extraction footprint"],["Material discrepancy identified","☐ No  ☐ Yes · details below"],["Auditor assessment","☐ Consistent with records reviewed  ☐ Partially consistent  ☐ Not supported  ☐ Unable to conclude"],["Evidence / document references","__________________________________________________"],["Auditor observations and limitations","__________________________________________________"],["Follow-up required / action owner","__________________________________________________"],["Auditor signature / date","__________________________________________________"]])+"<p>Independence statement: The auditor's assessment, satellite-derived observations and field-team annotations are separate evidence categories.</p>"+
      "<h2>12. Intellectual property and attribution notice</h2><p><b>Originator attribution: Raja Vadlamani.</b></p><p>The dMRV concept, framework, analytical methodology and report architecture presented in this report are attributed to Raja Vadlamani. This attribution identifies the stated originator of the dMRV framework; it is not, by itself, a legal determination of ownership of every element incorporated in the report.</p><p>This notice communicates the originator's intellectual property interest in the original dMRV concept, framework, methodology and authored report structure, to the extent such rights subsist under applicable law and are not subject to prior contractual or other rights.</p><p>No part of the original dMRV framework or authored materials may be reproduced, adapted, distributed, published or used for commercial purposes without prior written permission from the relevant rights holder, except where permitted by law or an applicable written licence.</p><p>Third-party satellite data, basemaps, software libraries, platform services, trademarks and other materials remain subject to their respective owners' terms, licences and attribution requirements. Rights arising under employment, consultancy, service, funding or collaboration agreements remain subject to the applicable agreement and law.</p><p>For permissions or rights enquiries, contact the originator or relevant rights holder through an independently verified contact channel.</p><p><b>End of field report.</b></p><div class='foot'>Report ref: "+esc(reportRef)+" · Run ID: "+esc(run.id)+" · Observation-data SHA-256: "+observationHash+"</div><p class='no-print muted'>Use Print → Save as PDF to export this report. The report is run-scoped and contains no observations from earlier runs.</p><script>window.addEventListener('load',()=>window.print());</script></body></html>";
    reportWindow.document.open();reportWindow.document.write(html);reportWindow.document.close();
  }catch(error){reportWindow.close();showMessage("audit-run-message","Could not generate evidence report: "+error.message,true);}
}

async function loadAuditFieldOptions() {
  const select = $("audit-field-select");
  if (!select) return;
  select.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Select a registered SDE field";
  select.append(placeholder);
  try {
    const fields = await restRequest("audit_fields?select=id,field_code,crop,village,district,state,is_synthetic,location_verified_status&order=created_at.desc&limit=200");
    for (const field of fields || []) {
      const option = document.createElement("option");
      option.value = field.id;
      option.textContent = [field.field_code, field.crop, field.village, field.district, field.state, field.is_synthetic ? "DEMO" : ""].filter(Boolean).join(" · ");
      select.append(option);
    }
    if (!fields?.length) placeholder.textContent = "No registered SDE fields";
  } catch (error) {
    placeholder.textContent = "Could not load SDE fields";
    showMessage("audit-run-message", error.message, true);
  }
}
async function loadAuditFieldEvidence(fieldId) {
  const summary = $("audit-field-summary");
  const reportHost = $("audit-run-reports");
  if(reportHost) reportHost.replaceChildren();
  const rows = $("audit-observation-rows");
  rows.replaceChildren();
  if (!fieldId) {
    summary.textContent = "Select a field to view its latest registered boundary and verification status.";
    const tr = document.createElement("tr"), td = document.createElement("td");
    td.colSpan = 5; td.textContent = "No satellite observations loaded."; tr.append(td); rows.append(tr);
    return;
  }
  summary.textContent = "Loading field boundary and audit history…";
  try {
    const [fields, boundaries, runs] = await Promise.all([
      restRequest("audit_fields?id=eq." + encodeURIComponent(fieldId) + "&select=id,field_code,crop,village,district,state,location_verified_status,is_synthetic&limit=1"),
      restRequest("audit_boundaries?field_id=eq." + encodeURIComponent(fieldId) + "&select=id,version_no,original_filename,area_m2,vertex_count,source_sha256,uploaded_at,geometry_geojson,geometry_bbox,geometry_validation&order=version_no.desc&limit=50"),
      restRequest("audit_runs?field_id=eq." + encodeURIComponent(fieldId) + "&select=id,monitoring_start,monitoring_end,status,finding,summary,requested_at,completed_at&order=requested_at.desc&limit=10")
    ]);
    const field = fields?.[0], boundaryList = boundaries || [], boundary = boundaryList[0];
    if (!field) throw new Error("The selected field is no longer available in the SDE register.");
    summary.textContent = [
      "Field: " + field.field_code,
      "Latest boundary: " + (boundary ? "v" + boundary.version_no : "Not registered"),
      "Stored area: " + (boundary?.area_m2 ? Number(boundary.area_m2).toLocaleString("en-IN",{maximumFractionDigits:2}) + " m² (PostGIS)" : "Not available"),
      "Vertices: " + (boundary?.vertex_count ?? "Not recorded"),
      "Location verification: " + (field.location_verified_status || "UNABLE_TO_VERIFY"),
      "Record: " + (field.is_synthetic ? "SYNTHETIC DEMO" : "Field record"),
      "Latest audit runs: " + (runs?.length || 0)
    ].join(" · ");
    if(reportHost && runs?.length){
      const heading=document.createElement("p");heading.className="muted small";heading.textContent="Downloadable evidence reports";reportHost.append(heading);
      for(const run of runs){
        const button=document.createElement("button");button.type="button";button.className="button secondary";button.style.margin="0 8px 8px 0";
        button.textContent="Report · "+new Date(run.requested_at).toLocaleString("en-IN")+" · "+run.status;
        button.addEventListener("click",()=>{const runBoundary=boundaryList.find(b=>Number(b.version_no)===Number(run.summary?.boundary_version))||boundary;generateAuditEvidenceReport(run,field,runBoundary);});reportHost.append(button);
      }
    }
    const allObs = [];
    for (const run of runs || []) {
      const observations = await restRequest("audit_observations?run_id=eq." + encodeURIComponent(run.id) + "&select=sensor,acquisition_key,product_name,provider,acquired_at,aggregation_start,aggregation_end,relative_orbit,orbit_direction,vv_median_db,vh_median_db,indices,valid_pixel_count,no_data_pixel_count,valid_pixel_fraction,quality_flags&order=acquired_at.asc&limit=1000");
      for (const observation of observations || []) allObs.push({...observation,audit_run_id:run.id,audit_run_requested_at:run.requested_at,audit_run_status:run.status});
    }
    allObs.sort((a,b)=>String(a.acquired_at||a.aggregation_start||"").localeCompare(String(b.acquired_at||b.aggregation_start||"")));
    if (!allObs.length) {
      const tr=document.createElement("tr"),td=document.createElement("td");
      td.colSpan=5;td.textContent="No satellite observations have been saved for this field. A completed extraction is required before interpretation.";
      tr.append(td);rows.append(tr);
    } else {
      for (const observation of allObs) {
        const tr=document.createElement("tr");
        const product=observation.product_name || observation.acquisition_key || "—";
        const values=observation.sensor==="S1"
          ? "VV " + (observation.vv_median_db ?? "—") + " dB · VH " + (observation.vh_median_db ?? "—") + " dB"
          : Object.entries(observation.indices||{}).map(([k,v])=>{const x=v&&typeof v==="object"?v.mean??v.median??"—":v;return k.toUpperCase()+" "+x;}).join(" · ") || "Indices unavailable";
        const pm=observation.provider_metadata||{};
        const denominator=pm.geometry_pixel_count??pm.geometryPixelCount??pm.provider_sample_count??pm.sample_count??pm.sampleCount??null;
        const basis=denominator!==null?(pm.geometry_pixel_count!==undefined||pm.geometryPixelCount!==undefined?"geometry pixels": "provider sample count"):"basis unavailable";
        const coverage=observation.valid_pixel_fraction===null||observation.valid_pixel_fraction===undefined?"Coverage not reported":(Number(observation.valid_pixel_fraction)*100).toFixed(1)+"% · "+basis;
        const quality=[...(Array.isArray(observation.quality_flags)?observation.quality_flags:[]),coverage,observation.valid_pixel_count!==null&&observation.valid_pixel_count!==undefined?"valid "+observation.valid_pixel_count:""].filter(Boolean).join(" · ");
        const runLabel=(observation.audit_run_requested_at?new Date(observation.audit_run_requested_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}):"Run date unavailable")+" · "+String(observation.audit_run_id||"").slice(0,8)+" · "+(observation.audit_run_status||"");
        for (const value of [
          runLabel,
          observation.acquired_at ? new Date(observation.acquired_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}) : (observation.aggregation_start ? new Date(observation.aggregation_start).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata"})+" – "+new Date(observation.aggregation_end).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata"})+" (5-day composite)" : "Date unavailable"),
          observation.sensor || "—",
          [product,observation.relative_orbit?"R"+observation.relative_orbit:"",observation.orbit_direction||""].filter(Boolean).join(" · "),
          values,quality
        ]) { const td=document.createElement("td");td.textContent=String(value);tr.append(td); }
        rows.append(tr);
      }
    }
  } catch(error) {
    summary.textContent="Could not load field evidence: "+error.message;
  }
}
function initializeAuditWorkflow() {
  const start=$("audit-start"),end=$("audit-end");
  if(!start||!end||$("audit-run-form").dataset.initialized==="true")return;
  $("audit-run-form").dataset.initialized="true";
  const today=new Date();
  const iso=(d)=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
  end.value=iso(today);
  const from=new Date(today);from.setDate(from.getDate()-180);start.value=iso(from);
  $("audit-field-select").addEventListener("change",()=>loadAuditFieldEvidence($("audit-field-select").value));
  $("audit-run-button").disabled=false;
  $("audit-run-form").addEventListener("submit",async(event)=>{
    event.preventDefault();
    const fieldId=$("audit-field-select").value,from=$("audit-start").value,to=$("audit-end").value;
    const orbit=$("audit-orbit").value,direction=$("audit-direction").value;
    if(!fieldId||!from||!to||from>to){showMessage("audit-run-message","Select a field and a valid monitoring period.",true);return;}
    if((Date.parse(to+"T00:00:00Z")-Date.parse(from+"T00:00:00Z"))/86400000>365){showMessage("audit-run-message","The monitoring period cannot exceed 365 days.",true);return;}
    const button=$("audit-run-button");button.disabled=true;button.textContent="Extracting Sentinel-1…";
    showMessage("audit-run-message","Searching Copernicus catalogue and extracting acquisition-level VV/VH statistics over the complete KML polygon. Please keep this page open.");
    try{
      const s1Response=await apiFetch(`${SUPABASE_URL}/functions/v1/sde-sentinel1-extract`,{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({fieldId,from,to,relativeOrbit:orbit||null,orbitDirection:direction||null})
      });
      const s1Text=await s1Response.text();let s1;try{s1=s1Text?JSON.parse(s1Text):{};}catch{throw new Error("Sentinel-1 service returned an unreadable response.");}
      if(!s1Response.ok||!s1.ok)throw new Error(s1.error||"Sentinel-1 extraction failed.");
      const orbitSelect=$("audit-orbit"),previous=orbitSelect.value;orbitSelect.replaceChildren();
      const automatic=document.createElement("option");automatic.value="";automatic.textContent="Most frequent available";orbitSelect.append(automatic);
      for(const option of s1.orbitOptions||[]){const item=document.createElement("option");item.value=String(option.orbit);item.textContent="Relative orbit "+option.orbit+" · "+option.direction+" · "+option.count+" dates";orbitSelect.append(item);}
      if(previous)orbitSelect.value=previous;
      showMessage("audit-run-message",`Sentinel-1 saved ${s1.savedObservations} acquisition observations. Retrieving Sentinel-2 five-day composites…`);
      button.textContent="Extracting Sentinel-2…";
      const s2Response=await apiFetch(`${SUPABASE_URL}/functions/v1/sde-sentinel2-extract`,{
        method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({runId:s1.runId})
      });
      const s2Text=await s2Response.text();let s2;try{s2=s2Text?JSON.parse(s2Text):{};}catch{throw new Error("Sentinel-2 service returned an unreadable response. S1 evidence remains saved in run "+s1.runId);}
      if(!s2Response.ok||!s2.ok)throw new Error("Sentinel-1 evidence is saved, but Sentinel-2 extraction failed: "+(s2.error||"unknown error")+" · Run "+s1.runId);
      showMessage("audit-run-message",`Evidence extraction saved. S1: ${s1.savedObservations} acquisitions · S2: ${s2.observationCount} five-day composites. Run ID: ${s1.runId}. Scientific status: VALIDATION ONLY; no drainage finding has been made.`);
      await loadAuditFieldEvidence(fieldId);
    }catch(error){showMessage("audit-run-message",error.message,true);await loadAuditFieldEvidence(fieldId);}
    finally{button.disabled=false;button.textContent="Run satellite evidence extraction";}
  });
  loadAuditFieldOptions();
}

async function loadWorkspaceData() {
  initializeAuditWorkflow();
  await Promise.all([loadProjects(), loadRegisteredFields(), loadAuditFieldOptions()]);
}

async function loadProjects() {
  const rows = $("project-rows");
  const select = $("project-select");
  rows.replaceChildren();
  select.replaceChildren();
  const emptyOption = document.createElement("option");
  emptyOption.value = "";
  emptyOption.textContent = "No project linked";
  select.append(emptyOption);
  try {
    const projects = await restRequest("audit_projects?select=id,project_reference,project_name,project_start_date,applicability_status&order=created_at.desc&limit=100");
    if (!projects?.length) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 4;
      cell.textContent = "No project references registered.";
      row.append(cell);
      rows.append(row);
      return;
    }
    for (const project of projects) {
      const option = document.createElement("option");
      option.value = project.id;
      option.textContent = `${project.project_reference} · ${project.project_name}`;
      select.append(option);
      const row = document.createElement("tr");
      for (const value of [
        `${project.project_reference} · ${project.project_name}`,
        project.project_start_date || "Not supplied",
        "VM0051 v1.1 reference",
        project.applicability_status || "NOT_ASSESSED"
      ]) {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.append(cell);
      }
      rows.append(row);
    }
  } catch (error) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 4;
    cell.textContent = error.message;
    row.append(cell);
    rows.append(row);
  }
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function buildBoundaryMapSvg(previous, latest) {
  const sets = [previous, latest].filter(Boolean).map((boundary) => {
    const g = boundary.geometry_geojson;
    if (g?.type === "Polygon") return [g.coordinates];
    if (g?.type === "MultiPolygon") return g.coordinates;
    return [];
  });
  const points = sets.flatMap((polygons) => polygons.flatMap((polygon) => polygon.flatMap((ring) => ring)));
  if (!points.length) return '<p class="map-note">Boundary geometry is unavailable for this comparison.</p>';
  const xs = points.map((p) => Number(p[0])), ys = points.map((p) => Number(p[1]));
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  if (!(maxX > minX && maxY > minY)) return '<p class="map-note">Boundary extent is not plottable.</p>';
  const w = 720, h = 400, pad = 24;
  const scale = Math.min((w - 2 * pad) / (maxX - minX), (h - 2 * pad) / (maxY - minY));
  const ox = (w - (maxX - minX) * scale) / 2, oy = (h - (maxY - minY) * scale) / 2;
  const project = (p) => [ox + (Number(p[0]) - minX) * scale, h - oy - (Number(p[1]) - minY) * scale];
  const paths = sets.map((polygons, index) => polygons.map((polygon) => {
    const d = polygon.map((ring) => ring.map((p, j) => {
      const [x, y] = project(p);
      return (j ? "L" : "M") + x.toFixed(2) + "," + y.toFixed(2);
    }).join(" ") + " Z").join(" ");
    const fill = index === 0 && previous ? "#d7b66e" : "#397b55";
    const stroke = index === 0 && previous ? "#9a742f" : "#17432f";
    return '<path d="' + d + '" fill="' + fill + '" fill-opacity=".42" fill-rule="evenodd" stroke="' + stroke + '" stroke-width="2"/>';
  }).join("")).join("");
  const legend = previous
    ? "Gold: previous v" + escapeHtml(previous.version_no) + " · Green: latest v" + escapeHtml(latest.version_no)
    : "Green: latest v" + escapeHtml(latest.version_no);
  return '<svg class="boundary-map" viewBox="0 0 ' + w + ' ' + h + '">' + paths + '</svg><p class="map-note">' + legend + '</p>';
}

function printBoundaryIntakeReport(field, boundaries) {
  const reportWindow = window.open("", "_blank");
  if (!reportWindow) {
    showMessage("upload-message", "The report window was blocked. Allow pop-ups for this site and try again.", true);
    return;
  }
  const ordered = [...boundaries].sort((a, b) => Number(a.version_no) - Number(b.version_no));
  const issues = [];
  ordered.forEach((item, index) => {
    if (Number(item.version_no) !== index + 1) issues.push("Expected v" + (index + 1) + " but found v" + item.version_no + ".");
    const expected = index ? ordered[index - 1].id : null;
    if ((item.supersedes_boundary_id || null) !== expected) {
      issues.push(index
        ? "v" + item.version_no + " is not linked to immediately preceding v" + ordered[index - 1].version_no + "."
        : "The initial version unexpectedly has a predecessor link.");
    }
  });
  const rows = ordered.map((item, index) => {
    const predecessor = ordered.find((x) => x.id === item.supersedes_boundary_id);
    const expected = index ? ordered[index - 1] : null;
    const linked = index ? item.supersedes_boundary_id === expected.id : !item.supersedes_boundary_id;
    const area = Number(item.area_m2), previousArea = index ? Number(ordered[index - 1].area_m2) : NaN;
    let delta = "Baseline";
    if (index && Number.isFinite(area) && Number.isFinite(previousArea) && previousArea > 0) {
      const change = area - previousArea, pct = change / previousArea * 100;
      delta = (change > 0 ? "+" : "") + change.toLocaleString("en-IN", {maximumFractionDigits:2}) +
        " m² (" + (pct > 0 ? "+" : "") + pct.toFixed(2) + "%)";
    } else if (index) delta = "Not available";
    const link = index === 0 ? "Initial version" : linked ? "v" + expected.version_no :
      predecessor ? "BROKEN · points to v" + predecessor.version_no : "MISSING LINK";
    return '<tr><td>v' + escapeHtml(item.version_no) + '</td><td>' + escapeHtml(item.original_filename) + '</td><td>' +
      (Number.isFinite(area) ? area.toLocaleString("en-IN",{maximumFractionDigits:2}) + " m²" : "Not recorded") +
      '</td><td>' + escapeHtml(item.vertex_count ?? "Not recorded") + '</td><td>' + escapeHtml(delta) +
      '</td><td class="hash">' + escapeHtml(item.source_sha256) + '</td><td>' + link +
      '</td><td>' + escapeHtml(item.uploaded_at ? new Date(item.uploaded_at).toLocaleString("en-IN") : "Not recorded") + '</td></tr>';
  }).join("");
  const latest = ordered[ordered.length - 1];
  const previous = ordered.length > 1 ? ordered[ordered.length - 2] : null;
  const map = latest ? buildBoundaryMapSvg(previous, latest) : '<p class="map-note">No boundary geometry is registered.</p>';
  const versionCheck = issues.length
    ? '<div class="flag warning"><strong>Version chain requires review.</strong><ul>' +
      issues.map((x) => "<li>" + escapeHtml(x) + "</li>").join("") +
      '</ul><p>Report generation does not modify historical records.</p></div>'
    : '<div class="flag success"><strong>Version chain check:</strong> Numbering and predecessor links are internally consistent.</div>';
  const generatedAt = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>KML Boundary Intake Report</title><style>' +
    'body{font:13px/1.5 Arial,sans-serif;color:#17221b;margin:32px auto;max-width:1100px;padding:0 24px}h1,h2{font-family:Georgia,serif;color:#173d2c}.sub,.map-note{color:#68756d}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:16px 0}.item{border:1px solid #dce5de;border-radius:8px;padding:10px}.label{font-size:10px;color:#68756d;text-transform:uppercase}.value{font-weight:bold;margin-top:4px}.flag{padding:12px 14px;border-radius:8px;margin:18px 0}.warning{border:1px solid #d7a59f;background:#fff4f2;color:#74342e}.success{border:1px solid #b9d4bf;background:#f0f7f1;color:#24583a}table{width:100%;border-collapse:collapse;margin-top:10px}th,td{text-align:left;vertical-align:top;border:1px solid #dce5de;padding:7px;font-size:9px}th{background:#f1f5f1}.hash{font-family:monospace;word-break:break-all}.boundary-map{width:100%;height:auto;border:1px solid #dce5de;background:#fbfcfb}.disclaimer{border-top:1px solid #dce5de;margin-top:22px;padding-top:12px;color:#56645b}.footer{margin-top:24px;font-size:10px;color:#7b867f}@media print{body{margin:12mm auto;padding:0}.no-print{display:none}}' +
    '</style></head><body><div class="sub">SAGE HARVEST · SINGLE DRAINAGE AUDIT WORKBENCH</div><h1>KML Boundary Intake Evidence Report</h1>' +
    '<div class="sub">Field boundary registration and provenance summary · Generated ' + escapeHtml(generatedAt) + ' IST</div><div class="grid">' +
    '<div class="item"><div class="label">Field code</div><div class="value">' + escapeHtml(field.field_code) + '</div></div>' +
    '<div class="item"><div class="label">Crop</div><div class="value">' + escapeHtml(field.crop) + '</div></div>' +
    '<div class="item"><div class="label">Record type</div><div class="value">' + (field.is_synthetic ? "SYNTHETIC / DEMO" : "FIELD RECORD") + '</div></div>' +
    '<div class="item"><div class="label">Village</div><div class="value">' + escapeHtml(field.village) + '</div></div>' +
    '<div class="item"><div class="label">District</div><div class="value">' + escapeHtml(field.district) + '</div></div>' +
    '<div class="item"><div class="label">State / Country</div><div class="value">' + escapeHtml(field.state) + ' / India</div></div>' +
    '<div class="item"><div class="label">Location verification</div><div class="value">' + escapeHtml(field.location_verified_status || "UNABLE_TO_VERIFY") + '</div></div>' +
    '<div class="item"><div class="label">Boundary versions</div><div class="value">' + ordered.length + '</div></div>' +
    '<div class="item"><div class="label">Version chain</div><div class="value">' + (issues.length ? "REVIEW REQUIRED" : "LINKS CONSISTENT") + '</div></div></div>' +
    versionCheck + '<h2>Boundary version history and file provenance</h2><table><thead><tr><th>Version</th><th>Original filename</th><th>PostGIS area</th><th>Vertices</th><th>Area change vs previous</th><th>SHA-256</th><th>Supersedes</th><th>Uploaded</th></tr></thead><tbody>' + rows + '</tbody></table>' +
    '<p class="sub">Area change compares stored areas of successive numbered versions. It is a geometric comparison, not proof that the cultivated or legally recognized parcel changed by the same amount.</p>' +
    '<h2>Boundary geometry comparison</h2><p class="sub">Overlay of the latest boundary and immediately preceding numbered version. This is a visual comparison of submitted KML geometry, not cadastral validation.</p>' + map +
    '<div class="flag warning"><strong>Location status:</strong> ' + escapeHtml(field.location_verified_status || "UNABLE_TO_VERIFY") + '. No independent match to an approved administrative-boundary dataset has been completed.</div>' +
    '<h2>Scope and limitations</h2><div class="disclaimer">This is an intake and boundary-provenance report only, not a Single Drainage Event audit conclusion.<ul><li>No Sentinel-1 or Sentinel-2 acquisition-level analysis.</li><li>No rainfall, calibrated VWC, or soil-moisture observations.</li><li>No drainage event, dry-period duration, or 15% VWC threshold result inferred.</li><li>No methodology applicability, verification, or carbon-credit eligibility assessed.</li><li>Stored area values are not cadastral survey certification.</li></ul></div>' +
    '<div class="footer">Application version ' + escapeHtml(APP_VERSION) + ' · Original KML files are retained in private evidence storage. Report generated from current registered field and boundary records.</div>' +
    '<p class="no-print sub">Use your browser Print dialog and choose “Save as PDF”.</p><script>window.addEventListener("load",()=>window.print());</script></body></html>';
  reportWindow.document.open(); reportWindow.document.write(html); reportWindow.document.close();
}

async function loadRegisteredFields() {
  const tbody = $("registry-rows");
  tbody.replaceChildren();
  const loading = document.createElement("tr");
  const loadingCell = document.createElement("td");
  loadingCell.colSpan = 5;
  loadingCell.textContent = "Loading registered fields…";
  loading.append(loadingCell);
  tbody.append(loading);
  try {
    const [fields, boundaries] = await Promise.all([
      restRequest("audit_fields?select=id,field_code,crop,village,district,state,is_synthetic,location_verified_status,created_at&order=created_at.desc&limit=200"),
      restRequest("audit_boundaries?select=id,field_id,version_no,original_filename,uploaded_at,source_sha256,area_m2,vertex_count,supersedes_boundary_id,geometry_geojson&order=uploaded_at.desc&limit=500")
    ]);
    tbody.replaceChildren();
    if (!fields?.length) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 5;
      cell.textContent = "No fields registered yet. Upload an original KML to begin.";
      row.append(cell);
      tbody.append(row);
      return;
    }
    const byField = new Map();
    for (const boundary of boundaries || []) {
      const current = byField.get(boundary.field_id) || [];
      current.push(boundary);
      byField.set(boundary.field_id, current);
    }
    for (const field of fields) {
      const row = document.createElement("tr");
      const code = document.createElement("td");
      const strong = document.createElement("strong");
      strong.textContent = field.field_code;
      code.append(strong);
      const list = byField.get(field.id) || [];
      if (list.length) {
        const reportButton = document.createElement("button");
        reportButton.type = "button";
        reportButton.className = "button secondary";
        reportButton.textContent = "Generate report";
        reportButton.style.display = "block";
        reportButton.style.marginTop = "7px";
        reportButton.style.padding = "7px 10px";
        reportButton.addEventListener("click", () => printBoundaryIntakeReport(field, list));
        code.append(reportButton);
      }
      const location = document.createElement("td");
      location.textContent = [field.crop, field.village, field.district, field.state].filter(Boolean).join(" · ");
      const versions = document.createElement("td");
      versions.textContent = list.length ? `${list.length} version(s) · latest v${Math.max(...list.map(x => x.version_no))}` : "No boundary";
      const status = document.createElement("td");
      status.textContent = field.location_verified_status || "UNABLE_TO_VERIFY";
      const type = document.createElement("td");
      type.textContent = field.is_synthetic ? "DEMO" : "Unverified";
      row.append(code, location, versions, status, type);
      tbody.append(row);
    }
  } catch (error) {
    tbody.replaceChildren();
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 5;
    cell.textContent = error.message;
    row.append(cell);
    tbody.append(row);
  }
}

async function restoreSession() {
  try {
    const saved = JSON.parse(sessionStorage.getItem("sda_session") || "null");
    if (!saved?.access_token || !saved?.refresh_token) return;
    state.accessToken = saved.access_token;
    state.refreshToken = saved.refresh_token;
    const user = await getCurrentUser();
    setSignedIn(user);
    await loadWorkspaceData();
  } catch {
    sessionStorage.removeItem("sda_session");
    state.accessToken = null;
    state.refreshToken = null;
  }
}

restoreSession();

$("refresh-register").addEventListener("click", loadRegisteredFields);
