/* Drainage Audit: fresh provider observations are displayed in browser state; the unified
   audit service retains raw dual-sensor evidence in drainage_audit_runs. This module never
   reads or writes s1_backscatter_observations. Existing field annotations remain separate. */
(function () {
  const setStatus = message => {
    const el = document.getElementById("s1AuditorStatus");
    if (el) el.textContent = message;
  };

  // Prevent the legacy saved-observation loader from being called by selection/date handlers.
  window.s1BackscatterLoadSaved = async function (force = false) {
    if (force && typeof s1BackscatterState !== "undefined") {
      s1BackscatterState.result = null;
      s1BackscatterState.annotations = [];
      s1BackscatterState.savedKey = "";
    }
  };

  function currentResultFields() {
    return Array.isArray(s1BackscatterState?.result?.fields)
      ? s1BackscatterState.result.fields : [];
  }

  function currentFieldPair(field) {
    const record = s1BackscatterFields().find(r => String(r.id) === String(field.fieldId));
    if (!record) throw new Error("The selected field record is no longer available in this workspace.");
    const observations = Array.isArray(field.observations) ? field.observations : [];
    const boundary = field.boundary || {};
    const rawRows = observations.map(o => ({
      acquisition_id: o.acquisitionId,
      acquired_at: o.acquiredAt || (o.date ? o.date + "T00:00:00.000Z" : ""),
      relative_orbit: Number(o.relativeOrbit),
      orbit_direction: o.orbitDirection,
      vv_db: Number(o.vvDb),
      vh_db: Number(o.vhDb),
      vv_minus_vh_db: Number(o.vvMinusVhDb),
      pixel_count: Number(o.pixelCount),
      center_lat: field.center?.latitude ?? null,
      center_lon: field.center?.longitude ?? null,
      center_method: field.center?.method || "KML polygon reference point",
      processing_version: s1BackscatterState.result?.processingVersion || "",
      source_metadata: {
        boundary_version_id: boundary.boundaryVersionId,
        source_reference: boundary.sourceReference,
        geometry_type: boundary.geometryType,
        geometry_srid: boundary.geometrySrid,
        geometry_area_m2: boundary.areaM2,
        geometry_vertex_count: boundary.vertexCount,
        geometry_pixel_count: o.geometryPixelCount,
        valid_coverage_pct: o.validCoveragePct
      }
    }));
    return {
      field: Object.assign({}, field, { rawRows }),
      record,
      observations,
      rawRows
    };
  }

  function xmlEscape(value) {
    return String(value == null ? "" : value).replace(/[&<>"]/g, c => ({
      "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;"
    }[c]));
  }
  function excelColumn(n) {
    let out = "";
    while (n > 0) {
      const r = (n - 1) % 26;
      out = String.fromCharCode(65 + r) + out;
      n = Math.floor((n - 1) / 26);
    }
    return out;
  }
  function worksheetXml(rows) {
    const body = rows.map((row, ri) => {
      const cells = row.map((value, ci) => {
        const ref = excelColumn(ci + 1) + (ri + 1);
        if (typeof value === "number" && Number.isFinite(value)) {
          return '<c r="' + ref + '"><v>' + value + '</v></c>';
        }
        const text = value == null ? "" : String(value);
        return '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' +
          xmlEscape(text) + '</t></is></c>';
      }).join("");
      return '<row r="' + (ri + 1) + '">' + cells + '</row>';
    }).join("");
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetData>' +
      body + '</sheetData></worksheet>';
  }

  async function buildWorkbook() {
    if (!window.JSZip) throw new Error("The Excel workbook library did not load. Refresh the page and try again.");
    const result = s1BackscatterState?.result;
    const pairs = currentResultFields().map(currentFieldPair);
    if (!pairs.length) throw new Error("Retrieve observations for at least one selected field before exporting.");
    const from = result.from || s1BackscatterState.from;
    const to = result.to || s1BackscatterState.to;
    const summary = [[
      "Field No", "Field Record ID", "KML Boundary Version", "KML Source",
      "Geometry Type", "Geometry SRID", "Area (m²)", "Boundary Vertices",
      "Reference Latitude", "Reference Longitude", "Relative Orbit", "Orbit Direction",
      "Acquisition Count", "Observation Count", "Date From", "Date To",
      "Processing Version", "Footprint Method", "Report Generated (UTC)"
    ]];
    const observations = [[
      "Field No", "Acquisition ID", "Acquired At (UTC)", "Date",
      "Relative Orbit", "Orbit Direction", "VV (dB)", "VH (dB)",
      "VV − VH (dB)", "Valid Pixel Count", "Geometry Pixel Count",
      "Valid Coverage (%)", "KML Boundary Version", "Processing Version"
    ]];
    const sentinel2Rows = [["Field No","Acquisition date","NDVI mean","NDVI P50","NDMI mean","NDMI P50","NDRE mean","NDRE P50","EVI mean","EVI P50","SAVI mean","SAVI P50","Sample pixels","No-data pixels","Spatial scope"]];
    const metadata = [
      ["Item", "Value"],
      ["Report type", "Drainage Audit — Sentinel-1 and Sentinel-2 full-KML polygon screening evidence"],
      ["Extraction mode", "Fresh Sentinel-1 and Sentinel-2 provider requests; evidence snapshots retained in public.drainage_audit_runs"],
      ["Persistence", "Fresh evidence snapshots are retained per audit run; routine operational observation tables are not modified"],
      ["Date range", String(from) + " to " + String(to)],
      ["Footprint", "Complete authoritative imported KML Polygon/MultiPolygon"],
      ["Catalogue discovery", "Bounding envelope used only for candidate-scene discovery; not for pixel statistics"],
      ["Interpretation", "Screening evidence only. Backscatter is not soil moisture and does not independently confirm a drainage event."],
      ["Generated at (UTC)", new Date().toISOString()]
    ];
    for (const pair of pairs) {
      const f = pair.field, b = f.boundary || {};
      summary.push([
        f.fieldNo, f.fieldId, b.boundaryVersionId, b.sourceReference,
        b.geometryType, b.geometrySrid == null ? "" : Number(b.geometrySrid),
        b.areaM2 == null ? "" : Number(b.areaM2),
        b.vertexCount == null ? "" : Number(b.vertexCount),
        f.center?.latitude == null ? "" : Number(f.center.latitude),
        f.center?.longitude == null ? "" : Number(f.center.longitude),
        f.orbit == null ? "" : Number(f.orbit),
        f.orbitDirection || "",
        Number(f.acquisitionCount || pair.observations.length),
        pair.observations.length, from, to,
        result.processingVersion || "", f.footprintMethod || result.footprintMethod || "",
        new Date().toISOString()
      ]);
      for (const o of pair.observations) {
        observations.push([
          f.fieldNo, o.acquisitionId, o.acquiredAt || "", o.date || "",
          Number(o.relativeOrbit), o.orbitDirection || "",
          Number(o.vvDb), Number(o.vhDb), Number(o.vvMinusVhDb),
          Number(o.pixelCount),
          o.geometryPixelCount == null ? "" : Number(o.geometryPixelCount),
          o.validCoveragePct == null ? "" : Number(o.validCoveragePct),
          b.boundaryVersionId || "", result.processingVersion || ""
        ]);
      }
      const s2 = window.s2DrainageAuditState?.byFieldId?.[String(f.fieldId)];
      if (s2?.from === from && s2?.to === to && Array.isArray(s2.observations)) {
        for (const o of s2.observations) {
          const v = o.indices || {}, n = key => v[key] || {};
          sentinel2Rows.push([
            f.fieldNo, o.date,
            n("ndvi").mean ?? "", n("ndvi").median ?? "",
            n("ndmi").mean ?? "", n("ndmi").median ?? "",
            n("ndre").mean ?? "", n("ndre").median ?? "",
            n("evi").mean ?? "", n("evi").median ?? "",
            n("savi").mean ?? "", n("savi").median ?? "",
            Math.max(0, ...Object.values(v).map(x => x.sampleCount || 0)),
            Math.max(0, ...Object.values(v).map(x => x.noDataCount || 0)),
            "Full imported KML polygon + bbox"
          ]);
        }
      }
    }
    const zip = new window.JSZip();
    zip.file("[Content_Types].xml",
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet4.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '</Types>');
    zip.file("_rels/.rels",
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>');
    zip.file("xl/workbook.xml",
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="Field Summary" sheetId="1" r:id="rId1"/>' +
      '<sheet name="Observations" sheetId="2" r:id="rId2"/>' +
      '<sheet name="Methodology" sheetId="3" r:id="rId3"/><sheet name="Sentinel-2" sheetId="4" r:id="rId4"/></sheets></workbook>');
    zip.file("xl/_rels/workbook.xml.rels",
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>' +
      '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet4.xml"/>' +
      '</Relationships>');
    zip.file("xl/worksheets/sheet1.xml", worksheetXml(summary));
    zip.file("xl/worksheets/sheet2.xml", worksheetXml(observations));
    zip.file("xl/worksheets/sheet3.xml", worksheetXml(metadata));
    zip.file("xl/worksheets/sheet4.xml", worksheetXml(sentinel2Rows));
    return zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      compression: "DEFLATE", compressionOptions: { level: 6 } });
  }

  async function exportExcel() {
    const button = document.getElementById("s1ExportExcel");
    if (button) button.disabled = true;
    try {
      const result = s1BackscatterState?.result;
      if (!result?.fields?.length) throw new Error("Retrieve fresh observations for the selected field before exporting.");
      setStatus("Preparing the Excel workbook from current browser-session observations…");
      const blob = await buildWorkbook();
      s1BackscatterDownload("Drainage_Audit_Sentinel1_" + (result.from || "from") + "_to_" +
        (result.to || "to") + ".xlsx", blob);
      setStatus("Excel workbook generated from the current extraction. The audit evidence snapshot is retained; routine operational observation tables are unchanged.");
    } catch (error) {
      setStatus("Excel export failed: " + (error?.message || "Unknown error"));
    } finally {
      if (button) button.disabled = false;
    }
  }

  async function pdfForFields(selectedOnly) {
    const result = s1BackscatterState?.result;
    const pairs = currentResultFields().map(currentFieldPair);
    if (!pairs.length) throw new Error("Retrieve fresh observations before generating PDF reports.");
    if (!window.pdfMake || !window.JSZip) throw new Error("PDF or ZIP library did not load. Refresh the page and try again.");
    const from = result.from || s1BackscatterState.from;
    const to = result.to || s1BackscatterState.to;
    const zip = new window.JSZip();
    let count = 0;
    for (const pair of pairs) {
      const context = {
        from, to, bufferM: 0,
        relativeOrbit: pair.field.orbit == null ? "" : String(pair.field.orbit),
        orbitDirection: pair.field.orbitDirection || "AUTO",
        annotations: (s1BackscatterState.annotations || []).filter(a =>
          String(a.field_record_id) === String(pair.record.id)),
        generatedAt: new Date().toISOString(),
        auditRunId: pair.field.auditRunId || result.auditRunId || null,
        auditEvidenceId: pair.field.auditEvidenceId || null,
        evidenceSha256: pair.field.evidenceSha256 || null,
        auditRequestedAt: result.auditRequestedAt || null,
        sentinel2: (window.s2DrainageAuditState?.byFieldId?.[String(pair.field.fieldId)]?.from === from &&
          window.s2DrainageAuditState?.byFieldId?.[String(pair.field.fieldId)]?.to === to)
          ? window.s2DrainageAuditState.byFieldId[String(pair.field.fieldId)] : null
      };
      context.observationHash = await s1PdfObservationHash(pair.field);
      setStatus("Building PDF " + (count + 1) + " of " + pairs.length + " · " + pair.record.fieldNo + "…");
      const blob = await s1PdfBuildReport(pair.field, pair.record, context);
      zip.file("Drainage_Audit_" + s1AuditorFieldLabel(pair.record) + ".pdf", blob);
      count++;
    }
    if (selectedOnly && count !== 1) throw new Error("Select exactly one field to create a single-field PDF.");
    if (selectedOnly) {
      const file = Object.values(zip.files)[0];
      const blob = await file.async("blob");
      s1BackscatterDownload("Drainage_Audit_" + s1AuditorFieldLabel(pairs[0].record) + "_" + from + "_to_" + to + ".pdf", blob);
    } else {
      const archive = await zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } });
      s1BackscatterDownload("Drainage_Audit_PDF_Reports_" + from + "_to_" + to + ".zip", archive);
    }
    setStatus("PDF report" + (count === 1 ? "" : "s") + " generated from current browser-session observations. The audit evidence snapshot is retained; routine operational observation tables are unchanged.");
  }

  async function wordForFields() {
    const result = s1BackscatterState?.result;
    const pairs = currentResultFields().map(currentFieldPair);
    if (!pairs.length) throw new Error("Retrieve fresh observations before generating Word reports.");
    if (!window.docx) throw new Error("The Word report library did not load. Refresh the page and try again.");
    const from = result.from || s1BackscatterState.from;
    const to = result.to || s1BackscatterState.to;
    const zip = new window.JSZip();
    for (let i = 0; i < pairs.length; i++) {
      const pair = pairs[i];
      const context = {
        from, to, bufferM: 0,
        relativeOrbit: pair.field.orbit == null ? "" : String(pair.field.orbit),
        orbitDirection: pair.field.orbitDirection || "AUTO",
        annotations: (s1BackscatterState.annotations || []).filter(a =>
          String(a.field_record_id) === String(pair.record.id)),
        generatedAt: new Date().toISOString(),
        auditRunId: pair.field.auditRunId || result.auditRunId || null,
        auditEvidenceId: pair.field.auditEvidenceId || null,
        evidenceSha256: pair.field.evidenceSha256 || null,
        auditRequestedAt: result.auditRequestedAt || null,
        observationHash: await s1PdfObservationHash(pair.field),
        sentinel2: (window.s2DrainageAuditState?.byFieldId?.[String(pair.field.fieldId)]?.from === from &&
          window.s2DrainageAuditState?.byFieldId?.[String(pair.field.fieldId)]?.to === to)
          ? window.s2DrainageAuditState.byFieldId[String(pair.field.fieldId)] : null
      };
      setStatus("Building Word report " + (i + 1) + " of " + pairs.length + " · " + pair.record.fieldNo + "…");
      const blob = await s1AuditorBuildDocx(pair.field, pair.record, context);
      zip.file("Drainage_Audit_" + s1AuditorFieldLabel(pair.record) + ".docx", blob);
    }
    if (pairs.length === 1) {
      const blob = await Object.values(zip.files)[0].async("blob");
      s1BackscatterDownload("Drainage_Audit_" + s1AuditorFieldLabel(pairs[0].record) + "_" + from + "_to_" + to + ".docx", blob);
    } else {
      const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
      s1BackscatterDownload("Drainage_Audit_Word_Reports_" + from + "_to_" + to + ".zip", blob);
    }
    setStatus("Word report(s) generated from the unified fresh dual-sensor audit run. The retained evidence record is identified in each report.");
  }

  window.s1BackscatterGenerateSingleAuditorReport = async function () {
    const button = document.getElementById("s1AuditorSingleReport");
    if (button) button.disabled = true;
    try { await wordForFields(); }
    catch (error) { setStatus("Word report failed: " + (error?.message || "Unknown error")); }
    finally { if (button) button.disabled = false; }
  };
  window.s1BackscatterGenerateAuditorReports = async function () {
    const button = document.getElementById("s1AuditorReports");
    if (button) button.disabled = true;
    try { await wordForFields(); }
    catch (error) { setStatus("Word report failed: " + (error?.message || "Unknown error")); }
    finally { if (button) button.disabled = false; }
  };
  window.s1PdfGenerateSelectedField = async function () {
    const button = document.getElementById("s1AuditorSinglePdf");
    if (button) button.disabled = true;
    try { await pdfForFields(true); }
    catch (error) { setStatus("PDF export failed: " + (error?.message || "Unknown error")); }
    finally { if (button) button.disabled = false; }
  };
  window.s1PdfGenerateAllFields = async function () {
    const button = document.getElementById("s1AuditorPdfs");
    if (button) button.disabled = true;
    try { await pdfForFields(false); }
    catch (error) { setStatus("PDF export failed: " + (error?.message || "Unknown error")); }
    finally { if (button) button.disabled = false; }
  };

  // Preserve the complete existing Drainage Audit UI and add Excel as an additional export.
  const originalMarkup = window.s1BackscatterPanelMarkup;
  if (typeof originalMarkup === "function") {
    window.s1BackscatterPanelMarkup = function () {
      let html = originalMarkup();
      html = html.replace(
        /(<button[^>]*id="s1ExportCsv"[^>]*>[\s\S]*?<\/button>)/,
        '$1<button type="button" class="outline" id="s1ExportExcel">Export Excel workbook (.xlsx)</button>'
      );
      html = html.replace(
        "Reports use saved Sentinel-1 observations for every eligible paddy/rice field in the selected date range; report generation does not trigger a new satellite extraction.",
        "Reports use the unified fresh Sentinel-1 and Sentinel-2 audit run. Provider request/response evidence is retained in public.drainage_audit_runs; routine operational observation tables are not used as the audit evidence source."
      );
      return html;
    };
  }

  document.addEventListener("click", event => {
    if (event.target?.closest?.("#s1ExportExcel")) exportExcel();
  });
})();
