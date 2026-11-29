import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const config = window.SINGLE_DRAINAGE_AUDIT_CONFIG;
if (!config?.supabaseUrl || !config?.supabasePublishableKey) {
  throw new Error("Supabase public configuration is missing.");
}
const supabase = createClient(config.supabaseUrl, config.supabasePublishableKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});
const ADMIN_EMAIL = "v_raja_s@live.com";
const $ = (id) => document.getElementById(id);
const setStatus = (id, message, kind = "") => {
  const el = $(id);
  el.textContent = message;
  el.className = "status" + (kind ? " " + kind : "");
  el.classList.remove("hidden");
};
const safeText = (value) => value == null ? "" : String(value);

function parseCoordinates(text) {
  const tuples = text.trim().split(/\s+/).filter(Boolean).map((token) => {
    const parts = token.split(",").map(Number);
    if (parts.length < 2 || !Number.isFinite(parts[0]) || !Number.isFinite(parts[1])) {
      throw new Error("KML contains an invalid coordinate tuple.");
    }
    const [lon, lat] = parts;
    if (lon < -180 || lon > 180 || lat < -90 || lat > 90) {
      throw new Error("KML coordinates are outside valid longitude/latitude ranges.");
    }
    return [lon, lat];
  });
  if (tuples.length < 3) throw new Error("A polygon ring must contain at least three vertices.");
  const first = tuples[0], last = tuples[tuples.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) tuples.push([...first]);
  if (tuples.length < 4) throw new Error("A closed polygon ring must contain at least four coordinate tuples.");
  return tuples;
}

function ringFromBoundary(boundary) {
  const ring = boundary.getElementsByTagNameNS("*", "LinearRing")[0];
  const coordinates = ring?.getElementsByTagNameNS("*", "coordinates")[0]?.textContent;
  if (!coordinates) throw new Error("A KML polygon boundary is missing LinearRing coordinates.");
  return parseCoordinates(coordinates);
}

function parseKmlGeometry(xmlText) {
  const doc = new DOMParser().parseFromString(xmlText, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("The KML XML could not be parsed.");
  const polygons = Array.from(doc.getElementsByTagNameNS("*", "Polygon"));
  if (!polygons.length) throw new Error("No KML Polygon was found. Point/line-only KML files cannot be used as field boundaries.");
  const coordinates = polygons.map((polygon) => {
    const outer = Array.from(polygon.children).find((node) => node.localName === "outerBoundaryIs");
    if (!outer) throw new Error("A KML polygon is missing its outer boundary.");
    const rings = [ringFromBoundary(outer)];
    const inners = Array.from(polygon.children).filter((node) => node.localName === "innerBoundaryIs");
    for (const inner of inners) rings.push(ringFromBoundary(inner));
    return rings;
  });
  return coordinates.length === 1
    ? { type: "Polygon", coordinates: coordinates[0] }
    : { type: "MultiPolygon", coordinates };
}

async function sha256Hex(buffer) {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function safeFilename(name) {
  return name.normalize("NFKC").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120) || "boundary.kml";
}

async function loadFields() {
  const { data, error } = await supabase
    .from("audit_fields")
    .select("id,field_code,crop,village,district,state,is_synthetic,location_verified_status,created_at")
    .order("created_at", { ascending: false });
  if (error) throw error;
  const list = $("field-list");
  list.replaceChildren();
  if (!data?.length) {
    const p = document.createElement("p");
    p.className = "muted";
    p.textContent = "No fields registered yet.";
    list.append(p);
    return;
  }
  for (const field of data) {
    const item = document.createElement("div");
    item.className = "field";
    const left = document.createElement("div");
    const strong = document.createElement("strong");
    strong.textContent = field.field_code;
    const small = document.createElement("div");
    small.className = "muted";
    small.textContent = [field.crop, field.village, field.district, field.state].filter(Boolean).join(" · ") || "Location not supplied";
    left.append(strong, small);
    const tag = document.createElement("span");
    tag.className = "tag" + (field.is_synthetic ? " demo" : "");
    tag.textContent = field.is_synthetic ? "DEMO - NOT FOR AUDIT USE" : field.location_verified_status;
    item.append(left, tag);
    list.append(item);
  }
}

async function refreshSession() {
  const { data: { session } } = await supabase.auth.getSession();
  const signedIn = Boolean(session?.user);
  $("workspace").classList.toggle("hidden", !signedIn);
  $("fields-card").classList.toggle("hidden", !signedIn);
  $("send-link").classList.toggle("hidden", signedIn);
  $("sign-out").classList.toggle("hidden", !signedIn);
  if (signedIn) {
    if (session.user.email?.toLowerCase() !== ADMIN_EMAIL) {
      await supabase.auth.signOut();
      setStatus("auth-status", "This email is not the configured administrator account.", "error");
      return;
    }
    $("email").value = session.user.email;
    try { await loadFields(); }
    catch (error) { setStatus("auth-status", "Could not load fields: " + error.message, "error"); }
  }
}

$("send-link").addEventListener("click", async () => {
  const email = $("email").value.trim().toLowerCase();
  if (email !== ADMIN_EMAIL) {
    setStatus("auth-status", "Use the authorised administrator email.", "error");
    return;
  }
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: window.location.origin + window.location.pathname, shouldCreateUser: false }
  });
  if (error) setStatus("auth-status", error.message, "error");
  else setStatus("auth-status", "A secure sign-in link has been sent to the administrator email. Open it in this browser.", "");
});

$("sign-out").addEventListener("click", async () => {
  const { error } = await supabase.auth.signOut();
  if (error) setStatus("auth-status", error.message, "error");
  else await refreshSession();
});
$("refresh").addEventListener("click", async () => {
  try { await loadFields(); }
  catch (error) { setStatus("upload-status", error.message, "error"); }
});

$("field-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = $("upload-button");
  const file = $("kml").files?.[0];
  if (!file) return setStatus("upload-status", "Select an original KML file.", "error");
  if (!file.name.toLowerCase().endsWith(".kml")) return setStatus("upload-status", "Only .kml files are accepted in this intake version. KMZ is not yet enabled.", "error");
  if (file.size > 25 * 1024 * 1024) return setStatus("upload-status", "File exceeds the configured 25 MiB storage limit.", "error");
  const fieldCode = $("field-code").value.trim();
  if (!fieldCode) return setStatus("upload-status", "Field code is required.", "error");
  button.disabled = true;
  $("upload-status").textContent = "Validating KML and calculating source hash…";
  let storagePath = null;
  try {
    const bytes = await file.arrayBuffer();
    const sourceSha256 = await sha256Hex(bytes);
    const xmlText = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const geometry = parseKmlGeometry(xmlText);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || user.email?.toLowerCase() !== ADMIN_EMAIL) throw new Error("Administrator session is not valid.");
    const objectName = crypto.randomUUID() + "_" + safeFilename(file.name);
    storagePath = user.id + "/" + objectName;
    const { error: uploadError } = await supabase.storage.from("audit-evidence").upload(storagePath, file, {
      contentType: "application/vnd.google-earth.kml+xml",
      cacheControl: "0",
      upsert: false
    });
    if (uploadError) throw uploadError;
    const { data, error } = await supabase.rpc("create_audit_field_with_boundary", {
      p_field_code: fieldCode,
      p_crop: $("crop").value,
      p_village: $("village").value.trim() || null,
      p_district: $("district").value.trim() || null,
      p_state: $("state").value.trim() || null,
      p_country: "India",
      p_is_synthetic: $("synthetic").checked,
      p_notes: $("notes").value.trim() || null,
      p_original_filename: file.name,
      p_source_sha256: sourceSha256,
      p_storage_path: storagePath,
      p_geometry_geojson: geometry
    });
    if (error) throw error;
    const created = Array.isArray(data) ? data[0] : data;
    setStatus("upload-status", "Boundary registered. Field ID: " + created.field_id + " · Boundary ID: " + created.boundary_id + " · Area: " + Number(created.area_m2).toFixed(1) + " m² · Vertices: " + created.vertex_count, "");
    $("field-form").reset();
    await loadFields();
  } catch (error) {
    if (storagePath) {
      const { error: cleanupError } = await supabase.storage.from("audit-evidence").remove([storagePath]);
      if (cleanupError) console.error("Private storage cleanup failed:", cleanupError.message);
    }
    setStatus("upload-status", error.message || "KML registration failed.", "error");
  } finally {
    button.disabled = false;
  }
});

supabase.auth.onAuthStateChange(() => { void refreshSession(); });
void refreshSession();
