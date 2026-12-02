# SOC Audit Workbench — Initial Scope

## 1. Product direction

Build this as a **desktop-only audit workbench**, following the interaction pattern and simplicity of the existing Single Drainage Audit.

There is **no mobile interface in this phase**. Do not design or develop mobile screens, field-officer apps, offline capture, GPS boundary walking, voice notes or field activity entry.

## 2. Input boundary

The sole user-supplied field input is an **original KML file** containing the field boundary.

- Accept a standard `.kml` file.
- Do not require Excel/CSV templates, grower forms, manual field measurements, photographs, questionnaires or additional field data at intake.
- Do not require the user to re-enter information that can be read from the KML.
- Preserve the original KML file unchanged.
- Generate and retain a SHA-256 hash for file integrity.
- Parse and preview the KML geometry in the browser.
- Validate geometry and calculate authoritative area using the approved backend spatial workflow.
- If a KML is malformed, empty or contains unsupported geometry, show a clear validation error rather than silently guessing or correcting it.

The KML is the only user-uploaded input at this stage. Any later satellite, weather, administrative-boundary or reference datasets must be obtained through explicitly configured system-side sources; they must not become additional manual intake requirements without approval.

## 3. Desktop workflow

1. **Administrator sign-in** — controlled access to the audit workspace.
2. **Audit/project registration** — create or select the audit reference using only the minimum metadata genuinely required to identify the audit.
3. **KML upload** — upload the original field-boundary KML.
4. **File integrity** — preserve the source and calculate its SHA-256 hash.
5. **Geometry preview** — display the parsed field boundary on a map.
6. **Geometry validation** — report parse/geometry status and authoritative area when available.
7. **Audit processing status** — show queued, processing, completed or failed states for configured analysis.
8. **Audit result and evidence view** — present outputs only when the underlying analysis and validation are implemented and supported.
9. **Export/report** — provide an audit report only after its contents and validation rules are defined.

Do not imply that uploading a KML alone proves SOC, carbon stock, sequestration, methodology compliance or credit eligibility.

## 4. Interface principles

- Follow the existing Single Drainage Audit's clean, restrained desktop workbench pattern.
- Keep the workflow simple and auditable: sign in → register/select audit → upload KML → preview/validate → review available results.
- Avoid a large enterprise navigation menu for this initial audit product.
- Show source-file provenance, processing status and validation limitations clearly.
- Keep every new file for this work under `/audit/seed-production-intelligence/`.
- Do not modify any existing Single Drainage Audit file directly under `/audit/`.

## 5. Explicit exclusions from this phase

- Mobile app or mobile-specific interface
- Manual grower/field data entry forms
- Excel/CSV uploads
- Manual GPS boundary capture
- Field inspections and field activity logging
- Manual photo or voice-note collection
- Offline field workflows
- Production planning, harvest, processing and seed inventory modules
- Any unverified SOC or carbon-credit claim

## 6. Open technical definition

The KML intake pattern is established. The SOC audit's actual analytical method is **not defined by this scope note**. Before implementing SOC calculations or making audit claims, document the required methodology, input datasets, temporal baseline, soil-carbon assumptions, uncertainty treatment, validation approach and report requirements. Do not infer these from the Single Drainage Audit, because drainage and soil organic carbon are different audit subjects.
