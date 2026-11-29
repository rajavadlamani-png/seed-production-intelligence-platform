# Canonical Auditor Report Specification

Word, PDF and offline evidence-bundle exports must be generated from one canonical report-data object. The two renderers must not implement separate analytical logic.

## Page 1 — decision summary

- Field code and project reference
- Finding and evidence grade
- Minimum observed dry-compatible span and maximum possible duration bound
- One- and two-acquisition sampling opportunity
- Location verification status and mismatch banner
- Data-quality flags, including blocking flags
- Clear statement: satellite-derived screening evidence only; not proof of drainage or soil dryness
- Synthetic watermark where applicable

## 1. Project and methodology context

- Project start date, methodology ID/version and applicable VCS template family
- Applicability status: NOT_ASSESSED / REFERENCE_REVIEWED / VVB_CONFIRMED
- Monitoring plan reference and hash
- Explicit note that the workbench is not Verra-approved software

## 2. Field identity and boundary

- Source field identifier and source-record location
- Original KML filename, SHA-256, boundary version and upload metadata
- Geometry type, PostGIS validity, area, vertices and bbox
- Point-on-surface used only as a map/location-check reference
- Complete extraction polygon and inward-buffer sensitivity
- Mixed-pixel risk and spatial-resolution explanation

## 3. Data sources and coverage

- Sentinel-1 product IDs, sensing times, platform, orbit, direction, incidence angle, units and processing
- Sentinel-2 acquisition/interval semantics, SCL mask, indices, resampling and valid-pixel coverage
- Rainfall source, product type, period support, grid cell, license and derived-data status
- Missing data and actual acquisition intervals; no interpolation

## 4. Observation tables and temporal plots

- Every observation with state, ambiguity/borderline status and quality flags
- VV, VH, VV−VH, spread and pixel statistics
- NDVI, NDMI, NDRE, EVI, SAVI, NDWI and MNDWI where available
- Rainfall context with pentad/daily semantics
- Crop-stage annotations and field activity records
- Actual timestamps and orbit labels; no synthetic daily points

## 5. Sequence findings

- Preceding wet observation
- Dry-compatible observations, if any
- Following re-wetting or end-of-season ambiguity
- Minimum observed span and maximum possible duration
- Sampling opportunity under actual acquisition gaps
- Explicit alternative explanations and why transitions were excluded

## 6. Evidence grading

- Not supported / Possible / Probable / Satellite-consistent
- Independent evidence streams and whether they are genuinely independent
- Missing corroboration and grade caps
- No "proven" or "confirmed" drainage wording

## 7. Quality assurance and sensitivity

- All quality checks with PASS/FLAG/BLOCKED/NOT_EVALUATED
- Threshold, orbit, geometry-buffer and rainfall sensitivity scenarios
- Batch false-positive review and validation-set performance
- Model card, feature rationale, validation protocol and metrics
- Synthetic-only tests clearly distinguished from independent field validation

## 8. Location verification

- Survey of India boundary dataset version and LGD code snapshot, if approved
- Stored vs resolved village/district/state
- MATCH / DISTRICT MISMATCH / STATE MISMATCH / UNABLE TO VERIFY
- Prominent NOT SUITABLE AS EVIDENCE banner on mismatch
- Authorized override reason, actor and timestamp; underlying mismatch remains visible

## 9. Auditor checklist and limitations

- Original source file available
- Raw provider data available
- Product-level acquisition attribution validated
- Pixel masks and coverage reviewed
- Crop calendar and farmer logbook available
- Independent reference data available
- Model validation status acceptable for intended use
- Reproducibility and spot-check instructions
- Unverified assumptions and unresolved issues

## 10. Provenance manifest

- Report reference and generated time
- Run, field, project and boundary IDs
- App, Worker, provider and model versions
- Methodology and VCS template references
- Original KML SHA-256
- Raw provider evidence SHA-256
- Normalized data SHA-256
- Configuration SHA-256
- Model/source-code SHA-256
- Manifest SHA-256
- Final PDF/Word SHA-256
- Export actor and privacy notice version

## Rendering rules

- Shared section numbering and shared source data for Word and PDF.
- Searchable/copyable PDF text with embedded fonts.
- No clipped tables; long tables may continue with repeated headers.
- No orphaned headings or split table rows.
- Page numbers, report reference and hashes in footer.
- Graph axis labels must not collide with titles; tick values rounded; class colours and reference bands clearly explained.
- Map attribution must remain visible; imagery date shown where available.
- Every visual must preserve no-interpolation semantics.
