# Methodology and evidence policy

**Document status:** design baseline; not a Verra-approved methodology or VVB-approved procedure.

**Reviewed:** 29 November 2026

## 1. Applicable program reference

### Primary methodology

Verra VM0051 v1.1, *Improved Management in Rice Production Systems*, active since 14 July 2026. It applies to projects implementing improved water and crop management practices in flooded rice systems to reduce greenhouse-gas emissions.

VM0051 v1.1 received ICVCM Core Carbon Principles approval. That approval applies to the methodology under the stated ICVCM conditions; it does not approve this application, its algorithm, any field observation, or a project's monitoring system.

**Digitalization status:** Verra's digitalized-methodologies page, checked 29 November 2026, lists VM0051 v1.0 as digitalized; it does not list v1.1 in that catalogue. This workbench is not the official Verra/Hedera Guardian digitalized methodology implementation. Do not describe it as Verra-approved dMRV software or as a compliant digitalized VM0051 v1.1 implementation.

VM0051 v1.0 is listed by Verra as inactivated on 1 August 2027. Project-specific transition provisions must be checked against the actual project registration, crediting period, request type and methodology-change history.

### VCS program version

Verra published VCS Program Version 5.0, but on 27 October 2026 moved the general effective date for most V5 requirements from 1 January 2027 to 1 July 2027. V5 is available for voluntary early use. Existing projects and submission types can have different transition treatment.

Accordingly, each audit run must record:
- methodology identifier and version;
- VCS program version;
- project start date and registration status, when supplied;
- monitoring-period dates;
- relevant effective-date/transition basis;
- the source document revision checked at run time.

Do not hard-code VCS v5 as universally applicable.

## VCS program-version transition

Verra's current VCS v5 resources state that VCS v5 is available for voluntary early use. Most VCS v5 requirements and mandatory use of VCS v5 project templates take effect on **1 July 2027**, subject to project start date and request-specific transition provisions.

- Projects with a start date before 1 July 2027 may use the VCS v5.0A template for the requests and requirements that retain specified VCS v4.7 provisions.
- Projects with a start date on or after 1 July 2027 use VCS v5.0B.
- Pre-1 July 2027 projects transition to v5.0B for the applicable crediting-period renewal or verification request that includes a baseline reassessment submitted on or after 1 January 2030.
- Project requests submitted after 1 July 2027 must use the applicable VCS v5 template even if the initial audit or public-comment process began under VCS v4.
- The v5.0A/v5.0B choice depends on the request type, project start date and which V5 updates apply. It must not be selected from project start date alone.

The workbench must therefore store project start date, request type/date, methodology version, applicable VCS template family and the documented transition basis. Do not select VCS v5.0A or v5.0B solely from the current calendar date. Confirm the exact applicable template with the project proponent and VVB before generating formal monitoring-report content.

## 2. What the satellite system assesses

The primary remote-sensing target is a **surface-water recession / non-inundation-compatible signature**.

It does not directly establish:
- absence of all standing water beneath a closed rice canopy;
- soil moisture below saturation;
- water-table depth;
- farmer drainage action or intent;
- irrigation schedule or compliance;
- methane emissions or emission reductions.

A field-level satellite signature is not a field inspection and is not proof of a drainage operation.

## 3. Evidence classes

Every item is tagged as one of:
- Measured: provider observation or documented field measurement.
- Derived: reproducible index, statistic or calculation.
- Satellite-inferred: interpreted surface-water/vegetation signature.
- Reported: farmer, field-staff or management annotation.
- Missing: required but unavailable or unverifiable.

## 4. Sensor roles

### Sentinel-1

Retain VV/VH and distribution statistics, actual sensing time, product name, platform, relative orbit, pass direction, incidence-angle metadata where available, processing chain, valid-pixel counts and noise/quality flags. Orbit/pass/platform groups remain separate until normalization is independently validated.

A 10 m output pixel spacing is not equivalent to 10 m effective spatial resolution. Sentinel-1 IW GRD high-resolution products have nominal resolution approximately 20 m by 22 m and pixel spacing approximately 10 m by 10 m. Field width and mixed-pixel risk must be assessed against effective resolution.

### Sentinel-2

Retain L2A product identifiers, actual acquisition timestamps, SCL mask counts, valid-pixel coverage, and field statistics for NDVI, NDMI, NDRE, EVI, SAVI and suitable water indices (NDWI/MNDWI). Exclude invalid, saturated/defective, cloud-shadow, cloud-probability, cirrus and snow/ice pixels according to a versioned mask policy. Class 7 (unclassified) is not automatically treated as clear.

Statistical API temporal aggregation/mosaicking intervals must not be reported as individual sensing timestamps. Prefer product/acquisition-level records or explicitly label interval composites.

## 5. Temporal screening logic

A candidate sequence must include:
1. an observed wet/flooded-compatible state before the interval;
2. one or more dry-compatible observations, with state uncertainty and quality retained;
3. subsequent re-wetting, or a separately labelled end-of-season boundary;
4. sufficient temporal evidence to bound the duration.

One dry-compatible acquisition does not establish a continuous duration. Minimum observed duration is bounded by first-to-last dry-compatible acquisition; maximum possible duration is bounded by the last wet-compatible observation before and first wet-compatible observation after. No single drainage date is inferred.

End-of-season/senescence/harvest sequences are not classified as mid-season drainage. Unknown crop calendar caps the grade at Possible.

## 6. Detection probability

For a stated D-day event, report the probability that the actual acquisition schedule would intersect the event under an explicitly stated random event-start assumption. This is a sampling-opportunity calculation, not model accuracy, event probability, or proof. Report the actual acquisition gaps and the probability of at least one observation separately from the probability of sufficient observations to bound duration.

## 7. Context and corroboration

- Compare with the field's own baseline and, where suitable, a cohort of nearby fields at comparable crop stages.
- Use Sentinel-2 water/vegetation indices as an independent optical stream, subject to valid coverage.
- Use rainfall as contextual evidence. CHIRPS v3 is proposed as the primary historical gridded rainfall product; its 0.05-degree grid is not field-scale. It is CC BY 4.0 and requires attribution. GPM IMERG Final can be a comparison source; its 0.1-degree grid is also coarse relative to a small paddy field.
- Rainfall does not prove inundation; absence of rainfall does not prove drainage.

## 8. Evidence grades

- Not supported: no adequate dry-compatible sequence or material contradictory evidence.
- Possible: limited satellite/context evidence, incomplete sequence or unresolved limitations.
- Probable: at least two independent, temporally consistent evidence streams agree and critical quality controls pass.
- Satellite-consistent: strong multi-sensor/temporal/contextual agreement with acceptable quality and no material unresolved contradictions.

No grade means verified, confirmed, proven, or methodology-compliant.

## 9. Auditability

Every run freezes a configuration before processing and retains:
- original KML and SHA-256;
- geometry version and extraction footprint;
- provider request/response evidence and hashes;
- source product identifiers and actual timestamps;
- code, Worker, processing and methodology versions;
- configuration JSON and SHA-256;
- derived-observation hash;
- report file hash;
- quality flags, exclusions, overrides and reviewer comments.

Raw evidence, boundary versions, completed run configuration and export records are immutable. Corrections create a new version or run; they do not rewrite historical evidence.

## 10. Validation status

This design requires validation against real field observations, documented project records, independent VVB feedback, and the exact methodology monitoring plan before operational reliance. No claim of Verra approval or VVB acceptance is made.
