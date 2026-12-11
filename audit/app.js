import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, AUTHORIZED_USER_ID, APP_VERSION } from "./config.js";
import { initializeCopernicusControlledTest } from "./seed-production-intelligence/copernicus-controlled-test.js";
import { initializeSocSentinel2Pilot } from "./seed-production-intelligence/sentinel2-pilot.js";
import { initializeSocBaselinePilot } from "./seed-production-intelligence/soc-baseline-pilot.js";

const $ = (id) => document.getElementById(id);

const workspaceViewTitles = {
  dashboard: "Dashboard",
  projects: "Project Register",
  fields: "Field Register",
  satellite: "Satellite Evidence",
  "soc-controlled-test": "SOC Controlled Test",
  "how-to": "How to Use This Platform",
  faqs: "Frequently Asked Questions",
  science: "Scientific References & Methodology",
  contact: "Contact & Support",
  privacy: "Data Governance & Privacy",
  confidentiality: "Confidentiality & Disclaimer",
  licences: "Licences & Attributions",
};

function activateWorkspaceView(viewName) {
  if (!workspaceViewTitles[viewName]) return;
  document.querySelectorAll(".workspace-view").forEach((view) => {
    const active = view.dataset.page === viewName;
    view.classList.toggle("active", active);
    view.hidden = !active;
  });
  document.querySelectorAll(".nav-item[data-view]").forEach((button) => {
    const active = button.dataset.view === viewName;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  const title = $("current-view-title");
  if (title) title.textContent = workspaceViewTitles[viewName];
  const shell = $("workspace");
  if (shell) shell.classList.remove("mobile-open");
  const toggle = $("sidebar-toggle");
  if (toggle) toggle.setAttribute("aria-expanded", "false");
}

function initializeWorkspaceNavigation() {
  const shell = $("workspace");
  if (!shell || shell.dataset.navigationReady === "true") return;
  shell.dataset.navigationReady = "true";
  shell.addEventListener("click", (event) => {
    const navButton = event.target.closest("[data-view]");
    const cardButton = event.target.closest("[data-go-view]");
    if (navButton) activateWorkspaceView(navButton.dataset.view);
    else if (cardButton) activateWorkspaceView(cardButton.dataset.goView);
  });
  const toggle = $("sidebar-toggle");
  if (toggle) {
    toggle.addEventListener("click", () => {
      const isOpen = shell.classList.toggle("mobile-open");
      toggle.setAttribute("aria-expanded", String(isOpen));
      toggle.setAttribute("aria-label", isOpen ? "Close navigation" : "Open navigation");
    });
  }
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && shell.classList.contains("mobile-open")) {
      shell.classList.remove("mobile-open");
      if (toggle) toggle.setAttribute("aria-expanded", "false");
    }
  });
  activateWorkspaceView("dashboard");
}
const state = { accessToken: null, refreshToken: null, user: null, parsed: null, file: null, previewZoomOffset: 0 };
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
  initializeWorkspaceNavigation();
  activateWorkspaceView("dashboard");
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

  const normalizedValues = Object.fromEntries(Object.entries(values).map(([key, value]) => [key.toLowerCase().replace(/[^a-z0-9]/g, ""), value]));
  const farmerNameKeys = ["farmername", "growername", "cultivatorname", "ownername", "landownername", "beneficiaryname", "farmer", "grower", "cultivator", "owner"];
  const farmerNameKey = farmerNameKeys.find((key) => normalizedValues[key]);
  const farmerName = farmerNameKey ? normalizedValues[farmerNameKey] : "";

  return {
    documentName,
    placemarkName,
    farmerName,
    farmerNameSource: farmerNameKey ? "KML attribute: " + farmerNameKey : "",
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
    ["Farmer / grower name", metadata.farmerName],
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
  $("preview-map").innerHTML = renderPreviewMap(parsed) +
    '<div class="preview-map-status" role="status">Loading Esri World Imagery…</div>' +
    '<div class="preview-map-attribution">Basemap: Esri World Imagery · Boundary: uploaded KML · WGS84</div>';
  $("geometry-preview").classList.remove("hidden");
  $("preview-type").textContent = parsed.type;
  $("preview-polygons").textContent = String(parsed.polygonCount);
  $("preview-vertices").textContent = parsed.vertexCount.toLocaleString("en-IN");
  const areaAcres = parsed.areaM2 / 4046.8564224;
  $("preview-area").textContent = `${areaAcres.toLocaleString("en-IN", { minimumFractionDigits: 3, maximumFractionDigits: 3 })} acres (${parsed.areaM2.toLocaleString("en-IN", { maximumFractionDigits: 1 })} m²; approx.)`;
  $("preview-bbox").textContent = parsed.bbox.map((n) => n.toFixed(6)).join(", ");
  $("preview-hash").textContent = hash;
  state.previewZoomOffset = 0;
  enhancePreviewWithImagery(parsed, state.previewZoomOffset);
}

async function enhancePreviewWithImagery(parsed, zoomOffset = 0) {
  const host = $("preview-map");
  const status = host.querySelector(".preview-map-status");
  const polygons = parsed.type === "Polygon" ? [parsed.coordinates] : parsed.coordinates;
  const points = polygons.flatMap((polygon) => polygon.flatMap((ring) => ring))
    .filter((point) => Number.isFinite(point[0]) && Number.isFinite(point[1]));
  if (!points.length) return;
  const project = (lon, lat, zoom) => {
    const size = 256 * Math.pow(2, zoom);
    const safeLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
    const sin = Math.sin(safeLat * Math.PI / 180);
    return {
      x: (lon + 180) / 360 * size,
      y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size
    };
  };
  const west = Math.min(...points.map((p) => p[0]));
  const east = Math.max(...points.map((p) => p[0]));
  const south = Math.min(...points.map((p) => p[1]));
  const north = Math.max(...points.map((p) => p[1]));
  const width = 720, height = 420, padding = 42;
  let zoom = 10, centre = null;
  const preferredZoom = Math.max(10, Math.min(19, 17 + zoomOffset));
  for (let candidate = preferredZoom; candidate >= 10; candidate--) {
    const nw = project(west, north, candidate), se = project(east, south, candidate);
    if (se.x - nw.x <= width - padding * 2 && se.y - nw.y <= height - padding * 2) {
      zoom = candidate;
      centre = { x: (nw.x + se.x) / 2, y: (nw.y + se.y) / 2 };
      break;
    }
  }
  if (!centre) {
    const nw = project(west, north, zoom), se = project(east, south, zoom);
    centre = { x: (nw.x + se.x) / 2, y: (nw.y + se.y) / 2 };
  }
  const canvas = document.createElement("canvas");
  canvas.className = "preview-map-imagery";
  canvas.width = width;
  canvas.height = height;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Esri satellite imagery with the uploaded KML field boundary overlaid");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    if (status) status.textContent = "Satellite imagery is unavailable; showing the KML geometry preview.";
    return;
  }
  const left = centre.x - width / 2, top = centre.y - height / 2;
  const minTileX = Math.floor(left / 256), maxTileX = Math.floor((left + width) / 256);
  const minTileY = Math.floor(top / 256), maxTileY = Math.floor((top + height) / 256);
  const tileCount = (maxTileX - minTileX + 1) * (maxTileY - minTileY + 1);
  if (tileCount > 100) {
    if (status) status.textContent = "Field extent is too large for this preview scale; showing the KML geometry preview.";
    return;
  }
  const loadTile = (x, y) => new Promise((resolve, reject) => {
    const image = new Image();
    const timeout = window.setTimeout(() => reject(new Error("Imagery tile request timed out.")), 9000);
    // The canvas is display-only; it is never read back or exported. Avoid a
    // CORS-enabled image request so tiles can render when the service does not
    // return permissive Access-Control-Allow-Origin headers.
    image.onload = () => { window.clearTimeout(timeout); resolve({ image, x, y }); };
    image.onerror = () => { window.clearTimeout(timeout); reject(new Error("Imagery tile request failed (network, service response, or browser policy).")); };
    image.src = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/" + zoom + "/" + y + "/" + x;
  });
  try {
    const jobs = [];
    for (let x = minTileX; x <= maxTileX; x++) {
      for (let y = minTileY; y <= maxTileY; y++) jobs.push(loadTile(x, y));
    }
    const tiles = await Promise.all(jobs);
    if (state.parsed !== parsed || !host.isConnected) return;
    ctx.fillStyle = "#eef2ed";
    ctx.fillRect(0, 0, width, height);
    tiles.forEach(({ image, x, y }) => {
      ctx.drawImage(image, x * 256 - left, y * 256 - top, 256, 256);
    });
    const toCanvas = (point) => {
      const p = project(point[0], point[1], zoom);
      return [p.x - left, p.y - top];
    };
    polygons.forEach((polygon) => {
      ctx.beginPath();
      polygon.forEach((ring) => {
        ring.forEach((point, index) => {
          const [x, y] = toCanvas(point);
          if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.closePath();
      });
      ctx.fillStyle = "rgba(255, 205, 70, 0.12)";
      ctx.fill("evenodd");
      ctx.strokeStyle = "rgba(18, 38, 27, 0.92)";
      ctx.lineWidth = 6;
      ctx.lineJoin = "round";
      ctx.stroke();
      ctx.strokeStyle = "#ffd34f";
      ctx.lineWidth = 3;
      ctx.stroke();
    });
    const fallback = host.querySelector(".preview-map-svg");
    if (fallback) fallback.replaceWith(canvas);
    const oldControls = host.querySelector(".preview-map-controls");
    if (oldControls) oldControls.remove();
    const controls = document.createElement("div");
    controls.className = "preview-map-controls";
    controls.setAttribute("aria-label", "Satellite map zoom controls");
    controls.innerHTML = '<button type="button" data-map-zoom="in" aria-label="Zoom in">+</button><button type="button" data-map-zoom="out" aria-label="Zoom out">−</button><button type="button" data-map-zoom="reset">Reset view</button>';
    controls.addEventListener("click", (event) => {
      const button = event.target.closest("[data-map-zoom]");
      if (!button) return;
      if (button.dataset.mapZoom === "in") state.previewZoomOffset = Math.min(2, state.previewZoomOffset + 1);
      else if (button.dataset.mapZoom === "out") state.previewZoomOffset = Math.max(-7, state.previewZoomOffset - 1);
      else state.previewZoomOffset = 0;
      enhancePreviewWithImagery(parsed, state.previewZoomOffset);
    });
    host.appendChild(controls);
    if (status) status.textContent = "Satellite imagery loaded · Use + / − to adjust detail. Yellow outline marks the uploaded KML boundary.";
  } catch (error) {
    if (state.parsed === parsed && status) {
      status.textContent = "Satellite imagery could not be loaded (" + (error?.message || "unknown tile error") + "). The KML geometry preview remains available.";
    }
  }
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

$("farmer-name").addEventListener("input", () => { $("farmer-name").dataset.userEdited = "true"; });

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
    if (!$("farmer-name").dataset.userEdited) $("farmer-name").value = parsed.metadata.farmerName || "";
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
  const consent = $("data-terms-consent");
  if (!consent?.checked) {
    consent?.focus();
    showMessage("upload-message", "Please read and accept the Data Governance, Preservation & Ownership terms before submitting the KML.", true);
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
    farmerName: $("farmer-name").value.trim(),
    farmerNameSource: $("farmer-name").dataset.userEdited === "true" ? "MANUAL_ENTRY" : (state.parsed.metadata.farmerName ? state.parsed.metadata.farmerNameSource : "MANUAL_ENTRY"),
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
          source_metadata: { ...state.parsed.metadata, farmer_name: fieldMetadata.farmerName || null, farmer_name_source: fieldMetadata.farmerNameSource },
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
          kml_source_metadata: { ...state.parsed.metadata, farmer_name: fieldMetadata.farmerName || null, farmer_name_source: fieldMetadata.farmerNameSource },
          farmer_name: fieldMetadata.farmerName || null,
          farmer_name_source: fieldMetadata.farmerNameSource,
          app_version: APP_VERSION,
          terms_acceptance: {
            accepted: true,
            policy_version: "2026-12-01",
            accepted_at: new Date().toISOString(),
            accepted_by_user_id: state.user.id,
            accepted_by_email: state.user.email || null,
            acknowledgement: "The authenticated submitter confirmed authority to submit the KML and associated information, accepted the Data Governance, Preservation & Ownership terms, and acknowledged the non-editable, non-withdrawable, non-deletable and non-returnable treatment of registered KML records and Sage Harvest Agro Pvt. Limited ownership of platform-generated outputs.",
          },
        },
      }]),
    });

    showMessage("upload-message", `Successfully preserved original KML and registered boundary version ${versionNo}. Location remains UNABLE TO VERIFY.`);
    await loadRegisteredFields();
    $("upload-form").reset();
    $("field-code").value = fieldCode;
    $("crop").value = "Paddy";
    $("farmer-name").dataset.userEdited = "";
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
  if(String(run.status).toLowerCase()!=="completed"){
    showMessage("audit-run-message","A PDF can only be exported for a completed audit run.",true);
    return;
  }
  if(typeof window.sdePdfGenerate!=="function"||!window.pdfMake){
    showMessage("audit-run-message","The PDF report engine is still loading. Refresh the page and try again.",true);
    return;
  }
  try{
    showMessage("audit-run-message","Preparing the Beta-style PDF from this audit run's saved evidence…");
    const observations=await restRequest(
      "audit_observations?run_id=eq."+encodeURIComponent(run.id)+
      "&select=sensor,acquisition_key,product_name,provider,acquired_at,aggregation_start,aggregation_end,platform,relative_orbit,orbit_direction,vv_median_db,vh_median_db,vv_iqr_db,vh_iqr_db,indices,valid_pixel_count,no_data_pixel_count,valid_pixel_fraction,quality_flags,raw_response_path,raw_response_sha256,provider_metadata,processing_version&order=acquired_at.asc&limit=2000"
    );
    observations.sort((a,b)=>String(a.acquired_at||a.aggregation_start||"").localeCompare(String(b.acquired_at||b.aggregation_start||"")));
    const [sdeEvents,rainfall,moistureExtractions]=await Promise.all([
      restRequest("audit_sde_events?field_id=eq."+encodeURIComponent(field.id)+"&select=id,event_ref,reported_sde_date,photograph_status,source_record_reference,registered_at&order=reported_sde_date.asc&limit=500"),
      restRequest("audit_rainfall?run_id=eq."+encodeURIComponent(run.id)+"&select=observed_on,period_start,period_end,rainfall_mm,provider,dataset_version,spatial_resolution,temporal_support,source_product_type&order=observed_on.asc&limit=1000"),
      restRequest("audit_sde_moisture_extractions?field_id=eq."+encodeURIComponent(field.id)+"&select=id,sde_event_id,requested_start,requested_end,provider,product,variable,depth_interval,units,latitude,longitude,spatial_support,retrieved_at,observation_count,observations,response_sha256,source_metadata&order=retrieved_at.desc&limit=50")
    ]);
    const eventIds=(sdeEvents||[]).map(e=>e.id);
    const sdePhotos=eventIds.length?await restRequest("audit_sde_photographs?sde_event_id=in.("+eventIds.join(",")+")&select=sde_event_id,original_filename,mime_type,file_size_bytes,sha256,uploaded_at,capture_timestamp_exif,gps_latitude,gps_longitude,metadata_extraction_status,visible_timestamp_text,storage_path&order=uploaded_at.asc&limit=1000"):[];
    for(const photo of (sdePhotos||[]).filter(p=>["image/jpeg","image/png"].includes(p.mime_type)).slice(0,8)){
      try{
        const storagePath=photo.storage_path.split("/").map(encodeURIComponent).join("/");
        const signResponse=await apiFetch(SUPABASE_URL+"/storage/v1/object/sign/audit-evidence/"+storagePath,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({expiresIn:300})});
        if(!signResponse.ok)continue;
        const signed=await signResponse.json();const path=signed.signedURL||signed.signedUrl;if(!path)continue;
        const signedUrl=path.startsWith("http")?path:path.startsWith("/storage/v1/")?SUPABASE_URL+path:SUPABASE_URL+"/storage/v1"+(path.startsWith("/")?path:"/"+path);
        const imageResponse=await apiFetch(signedUrl);if(!imageResponse.ok)continue;
        const blob=await imageResponse.blob();if(blob.size>4*1024*1024)continue;
        photo.image_data_uri=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);});
      }catch{}
    }
    await window.sdePdfGenerate({run,field,boundary,observations,sdeEvents,sdePhotos,rainfall,moistureExtractions});
    showMessage("audit-run-message","Beta-style SDE PDF generated from the selected completed run. Scientific interpretation remains VALIDATION ONLY.");
  }catch(error){
    showMessage("audit-run-message","Could not generate SDE PDF: "+(error?.message||"Unknown error"),true);
  }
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

  // The historical moisture window is the default satellite window. A deliberate
  // edit to either satellite date detaches the pair until the user reapplies it.
  const moistureStart=$("sde-moisture-start"),moistureEnd=$("sde-moisture-end");
  const copyMoistureRange=$("audit-copy-moisture-range");
  let satelliteRangeOverridden=false;
  const syncSatelliteRange=()=>{
    if(satelliteRangeOverridden||!moistureStart?.value||!moistureEnd?.value)return;
    start.value=moistureStart.value;
    end.value=moistureEnd.value;
  };
  moistureStart?.addEventListener("change",syncSatelliteRange);
  moistureEnd?.addEventListener("change",syncSatelliteRange);
  start.addEventListener("change",()=>{satelliteRangeOverridden=true;});
  end.addEventListener("change",()=>{satelliteRangeOverridden=true;});
  copyMoistureRange?.addEventListener("click",()=>{
    if(!moistureStart?.value||!moistureEnd?.value||moistureStart.value>moistureEnd.value){
      showMessage("audit-run-message","Enter a valid historical moisture start and end date first.",true);
      return;
    }
    satelliteRangeOverridden=false;
    start.value=moistureStart.value;
    end.value=moistureEnd.value;
    showMessage("audit-run-message","Satellite monitoring dates now match the historical moisture date range. Sentinel-1 and Sentinel-2 will use this same period.");
  });
  syncSatelliteRange();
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
}


function exifMetadataFromJpeg(buffer) {
  const view = new DataView(buffer);
  const result = { captureTimestamp: null, latitude: null, longitude: null, status: "NO_METADATA", method: "CLIENT_JPEG_EXIF_1.0" };
  const readAscii = (offset, length) => {
    let out = "";
    for (let i = 0; i < length && offset + i < view.byteLength; i++) out += String.fromCharCode(view.getUint8(offset + i));
    return out.replace(/\0+$/, "");
  };
  try {
    if (view.getUint16(0) !== 0xffd8) return { ...result, status: "UNSUPPORTED" };
    let offset = 2, tiff = -1;
    while (offset + 4 < view.byteLength) {
      if (view.getUint8(offset) !== 0xff) break;
      const marker = view.getUint8(offset + 1), length = view.getUint16(offset + 2);
      if (marker === 0xe1 && readAscii(offset + 4, 6) === "Exif") { tiff = offset + 10; break; }
      if (length < 2) break;
      offset += 2 + length;
    }
    if (tiff < 0) return result;
    const little = view.getUint16(tiff) === 0x4949;
    if (!little && view.getUint16(tiff) !== 0x4d4d) return { ...result, status: "FAILED" };
    const u16 = o => view.getUint16(o, little), u32 = o => view.getUint32(o, little);
    const ifd0 = tiff + u32(tiff + 4);
    const entries = (base) => {
      const count = u16(base), map = new Map();
      for (let i=0;i<count;i++) { const p=base+2+i*12; map.set(u16(p),{type:u16(p+2),count:u32(p+4),value:p+8,raw:u32(p+8)}); }
      return map;
    };
    const readValue = (entry) => {
      const size = ({2:1,3:2,4:4,5:8,10:8}[entry.type]||1)*entry.count;
      const p = size <= 4 ? entry.value : tiff + entry.raw;
      if (entry.type === 2) return readAscii(p, entry.count);
      if (entry.type === 3) return entry.count === 1 ? u16(p) : Array.from({length:entry.count},(_,i)=>u16(p+i*2));
      if (entry.type === 4) return entry.count === 1 ? u32(p) : Array.from({length:entry.count},(_,i)=>u32(p+i*4));
      if (entry.type === 5) return Array.from({length:entry.count},(_,i)=>({n:u32(p+i*8),d:u32(p+i*8+4)}).n/Math.max(1,({n:u32(p+i*8),d:u32(p+i*8+4)}).d));
      return null;
    };
    const root=entries(ifd0), exifPointer=root.get(0x8769)?.raw, gpsPointer=root.get(0x8825)?.raw;
    if(exifPointer){const exif=entries(tiff+exifPointer);const stamp=exif.get(0x9003)||exif.get(0x9004);if(stamp){const value=readValue(stamp);if(typeof value==="string"&&/^\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}$/.test(value)){const iso=value.replace(/^(.{4}):(.{2}):(.{2}) /,"$1-$2-$3T");result.captureTimestamp=iso;}}}
    if(gpsPointer){const gps=entries(tiff+gpsPointer);const refLat=readValue(gps.get(1)),lat=readValue(gps.get(2)),refLon=readValue(gps.get(3)),lon=readValue(gps.get(4));const decimal=v=>Array.isArray(v)&&v.length>=3?v[0]+v[1]/60+v[2]/3600:null;if(decimal(lat)!==null&&decimal(lon)!==null){result.latitude=decimal(lat)*(refLat==="S"?-1:1);result.longitude=decimal(lon)*(refLon==="W"?-1:1);}}
    result.status=(result.captureTimestamp||result.latitude!==null)?"EXTRACTED":"NO_METADATA";
    return result;
  } catch { return { ...result, status: "FAILED" }; }
}
async function extractPhotoMetadata(file) {
  if(file.type!=="image/jpeg") return {captureTimestamp:null,latitude:null,longitude:null,status:"UNSUPPORTED",method:"CLIENT_JPEG_EXIF_1.0"};
  return exifMetadataFromJpeg(await file.arrayBuffer());
}
function safeEvidenceFilename(name) {
  return String(name||"photo").normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g,"_").replace(/^_+|_+$/g,"").slice(0,100)||"photo";
}
async function loadSdeEvents() {
  const rows=$("sde-event-rows"), select=$("sde-moisture-event");
  if(!rows||!select||!state.accessToken)return;
  rows.replaceChildren();select.replaceChildren();
  const empty=document.createElement("option");empty.value="";empty.textContent="Select a registered event";select.append(empty);
  try {
    const [events,fields]=await Promise.all([
      restRequest("audit_sde_events?select=id,event_ref,field_id,reported_sde_date,photograph_status,source_record_reference,registered_at&order=reported_sde_date.desc&limit=500"),
      restRequest("audit_fields?select=id,field_code&limit=500")
    ]);
    const fieldMap=new Map((fields||[]).map(f=>[f.id,f.field_code]));
    const photos=events?.length?await restRequest("audit_sde_photographs?sde_event_id=in.("+events.map(e=>e.id).join(",")+")&select=id,sde_event_id,original_filename,sha256,uploaded_at,capture_timestamp_exif,visible_timestamp_text,metadata_extraction_status&order=uploaded_at.asc"): [];
    const byEvent=new Map();for(const p of photos||[]){const a=byEvent.get(p.sde_event_id)||[];a.push(p);byEvent.set(p.sde_event_id,a);}
    for(const event of events||[]){
      const option=document.createElement("option");option.value=event.id;option.textContent=event.event_ref+" · "+event.reported_sde_date;select.append(option);
      const tr=document.createElement("tr");
      for(const value of [event.event_ref,fieldMap.get(event.field_id)||"Field unavailable",event.reported_sde_date,String((byEvent.get(event.id)||[]).length),event.photograph_status]){const td=document.createElement("td");td.textContent=String(value);tr.append(td);}
      rows.append(tr);
    }
    if(!events?.length){const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=5;td.textContent="No SDE events registered yet.";tr.append(td);rows.append(tr);}
    select.dataset.photoRecords=JSON.stringify(photos||[]);
    select.dataset.eventRecords=JSON.stringify(events||[]);
  } catch(error) {
    const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=5;td.textContent="Could not load SDE events: "+error.message;tr.append(td);rows.append(tr);
  }
}
async function loadSdeFieldOptions() {
  const select=$("sde-field-select");if(!select)return;
  try{
    const fields=await restRequest("audit_fields?select=id,field_code,crop,village,district,state,is_synthetic&order=created_at.desc&limit=500");
    const current=select.value;select.replaceChildren();
    const option=document.createElement("option");option.value="";option.textContent="Select a registered field";select.append(option);
    for(const field of fields||[]){const o=document.createElement("option");o.value=field.id;o.textContent=[field.field_code,field.crop,field.village,field.district,field.state,field.is_synthetic?"DEMO":""].filter(Boolean).join(" · ");select.append(o);}
    if(current)select.value=current;
  }catch(error){showMessage("sde-event-message","Could not load registered fields: "+error.message,true);}
}

function initializeSdeEvidence() {
  const form=$("sde-event-form");if(!form||form.dataset.initialized==="true")return;form.dataset.initialized="true";
  const today=new Date(),iso=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
  $("sde-reported-date").value=iso(today);
  $("sde-field-select").replaceChildren();
  const placeholder=document.createElement("option");placeholder.value="";placeholder.textContent="Select a registered field";$("sde-field-select").append(placeholder);
  form.addEventListener("submit",async event=>{
    event.preventDefault();
    const fieldId=$("sde-field-select").value,date=$("sde-reported-date").value,file=$("sde-photo-file").files?.[0]||null;
    if(!fieldId||!date){showMessage("sde-event-message","Select a registered field and reported SDE date.",true);return;}
    if(file&&(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>25*1024*1024)){showMessage("sde-event-message","Use a JPEG, PNG or WebP image up to 25 MB.",true);return;}
    const button=$("sde-save-button");button.disabled=true;button.textContent="Preserving evidence…";
    try{
      const [fieldRows,boundaries]=await Promise.all([
        restRequest("audit_fields?id=eq."+encodeURIComponent(fieldId)+"&select=id,field_code&limit=1"),
        restRequest("audit_boundaries?field_id=eq."+encodeURIComponent(fieldId)+"&select=id,version_no&order=version_no.desc&limit=1")
      ]);
      const field=fieldRows?.[0];if(!field)throw new Error("Selected field is not available.");
      const boundary=boundaries?.[0]||null;
      const eventId=crypto.randomUUID();
      const eventRef="SDE-"+field.field_code+"-"+date.replaceAll("-","")+"-"+eventId.slice(0,6).toUpperCase();
      const eventRows=await restRequest("audit_sde_events",{method:"POST",headers:{"Prefer":"return=representation"},body:JSON.stringify({
        id:eventId,field_id:fieldId,boundary_id:boundary?.id||null,event_ref:eventRef,reported_sde_date:date,
        source_record_reference:$("sde-source-reference").value.trim()||null,
        photograph_status:file?"PENDING_INTAKE":"NOT_SUPPLIED"
      })});
      if(file){
        const hash=await sha256(file),metadata=await extractPhotoMetadata(file);
        const path="sde/"+eventId+"/"+hash.slice(0,16)+"-"+safeEvidenceFilename(file.name);
        const upload=await apiFetch(SUPABASE_URL+"/storage/v1/object/audit-evidence/"+path,{method:"POST",headers:{"Content-Type":file.type,"x-upsert":"false"},body:file});
        const uploadText=await upload.text();if(!upload.ok)throw new Error("Event saved, but original photograph upload failed: "+uploadText.slice(0,240));
        const visible=$("sde-visible-timestamp").value.trim()||null;
        await restRequest("audit_sde_photographs",{method:"POST",headers:{"Prefer":"return=minimal"},body:JSON.stringify({
          sde_event_id:eventId,storage_path:path,original_filename:file.name,mime_type:file.type,file_size_bytes:file.size,sha256:hash,
          capture_timestamp_exif:metadata.captureTimestamp,gps_latitude:metadata.latitude,gps_longitude:metadata.longitude,
          metadata_extraction_status:metadata.status,metadata_extraction_method:metadata.method,
          visible_timestamp_text:visible
        })});
        await restRequest("audit_sde_events?id=eq."+encodeURIComponent(eventId),{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({photograph_status:"ATTACHED"})});
      }
      showMessage("sde-event-message",file?"SDE event and original photograph preserved. EXIF values are source metadata, not tamper-proof.":"SDE date recorded. Photograph status is NOT_SUPPLIED.");
      form.reset();$("sde-reported-date").value=iso(today);await loadSdeEvents();
    }catch(error){showMessage("sde-event-message",error.message,true);await loadSdeEvents();}
    finally{button.disabled=false;button.textContent="Save SDE event";}
  });
  $("sde-moisture-event").addEventListener("change",()=>{
    const selected=$("sde-moisture-event").value;
    const records=JSON.parse($("sde-moisture-event").dataset.eventRecords||"[]");
    const row=records.find(e=>e.id===selected);if(!row)return;
    const centre=new Date(row.reported_sde_date+"T12:00:00");
    const from=new Date(centre);from.setDate(from.getDate()-30);
    const to=new Date(centre);to.setDate(to.getDate()+30);
    const today=new Date();today.setHours(23,59,59,999);const cappedTo=to>today?today:to;
    $("sde-moisture-start").value=iso(from);$("sde-moisture-end").value=iso(cappedTo);
    // The SDE event selection populates these dates programmatically. Dispatch a
    // change event so the satellite monitoring window follows the selected range.
    $("sde-moisture-end").dispatchEvent(new Event("change",{bubbles:true}));
    $("sde-moisture-button").disabled=false;
  });
  $("sde-moisture-button").addEventListener("click",async()=>{
    const eventId=$("sde-moisture-event").value,from=$("sde-moisture-start").value,to=$("sde-moisture-end").value;
    if(!eventId||!from||!to||from>to){showMessage("sde-moisture-message","Select an event and a valid date range.",true);return;}
    const button=$("sde-moisture-button");button.disabled=true;button.textContent="Retrieving…";
    try{
      const eventRows=JSON.parse($("sde-moisture-event").dataset.eventRecords||"[]");const selectedEvent=eventRows.find(e=>e.id===eventId);const runs=selectedEvent?await restRequest("audit_runs?field_id=eq."+encodeURIComponent(selectedEvent.field_id)+"&status=eq.completed&monitoring_start=lte."+encodeURIComponent(selectedEvent.reported_sde_date)+"&monitoring_end=gte."+encodeURIComponent(selectedEvent.reported_sde_date)+"&select=id,requested_at&order=requested_at.desc&limit=1"):[];const response=await apiFetch(SUPABASE_URL+"/functions/v1/sde-moisture-context",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({eventId,from,to,runId:runs?.[0]?.id||null})});
      const raw=await response.text();let result;try{result=JSON.parse(raw);}catch{throw new Error("Historical soil-moisture service returned an unreadable response.");}
      if(!response.ok||!result.ok)throw new Error(result.error||"Historical soil-moisture extraction failed.");
      const host=$("sde-moisture-results");host.replaceChildren();
      const note=document.createElement("p");note.className="muted small";note.textContent=result.source+" · "+result.depth+" · "+result.units+" · "+result.spatialSupport;host.append(note);const rainfallNote=document.createElement("p");rainfallNote.className="muted small";rainfallNote.textContent="Precipitation: "+result.rainfallSource+". Separate ERA5 dataset and coarser grid; not the ERA5-Land soil-moisture grid.";host.append(rainfallNote);
      const table=document.createElement("table"),thead=document.createElement("thead"),hr=document.createElement("tr");
      for(const label of ["Date","ERA5-Land soil moisture (m³/m³)","ERA5 precipitation (mm/day)"]){const th=document.createElement("th");th.textContent=label;hr.append(th);}thead.append(hr);table.append(thead);
      const tbody=document.createElement("tbody");for(const item of result.observations){const tr=document.createElement("tr");for(const v of [item.date,item.value_m3_m3===null?"No data":Number(item.value_m3_m3).toFixed(4),item.rainfall_mm===null||item.rainfall_mm===undefined?"No data":Number(item.rainfall_mm).toFixed(2)]){const td=document.createElement("td");td.textContent=String(v);tr.append(td);}tbody.append(tr);}table.append(tbody);host.append(table);
      showMessage("sde-moisture-message","Saved "+result.observations.length+" daily reference record(s). SHA-256: "+result.responseSha256.slice(0,16)+"…");
    }catch(error){showMessage("sde-moisture-message",error.message,true);}
    finally{button.disabled=false;button.textContent="Extract historical soil moisture";}
  });
}

async function loadWorkspaceData() {
  initializeAuditWorkflow();
  initializeSdeEvidence();
  await Promise.all([loadProjects(), loadRegisteredFields(), loadAuditFieldOptions(), loadSdeFieldOptions(), loadSdeEvents()]);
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

initializeCopernicusControlledTest({
  getAccessToken: async () => {
    try {
      await getCurrentUser();
    } catch (error) {
      await refreshSession();
      await getCurrentUser();
    }
    return state.accessToken;
  },
  refreshAccessToken: refreshSession,
});

initializeSocSentinel2Pilot({
  getAccessToken: async () => {
    try {
      await getCurrentUser();
    } catch (error) {
      await refreshSession();
      await getCurrentUser();
    }
    return state.accessToken;
  },
  refreshAccessToken: refreshSession,
});

initializeSocBaselinePilot({
  getAccessToken: async () => {
    try {
      await getCurrentUser();
    } catch (error) {
      await refreshSession();
      await getCurrentUser();
    }
    return state.accessToken;
  },
  refreshAccessToken: refreshSession,
});

restoreSession();

$("refresh-register").addEventListener("click", loadRegisteredFields);
