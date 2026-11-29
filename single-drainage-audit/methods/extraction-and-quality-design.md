# Satellite extraction and quality-control design

**Status:** engineering design; provider-specific behaviour must be verified by integration tests before operational use.

## Sentinel-1 GRD

### Required provenance per product/acquisition
- Copernicus product identifier and product name
- sensing start/end timestamps in UTC
- platform (S1A/S1B/S1C as applicable)
- acquisition mode IW and polarization DV (VV+VH)
- relative orbit number and pass direction from catalogue metadata
- incidence angle metadata where available; otherwise explicit NULL and quality flag
- processing coefficient and orthorectification/DEM settings
- speckle-filter settings (explicitly state none if not applied)
- valid pixel count, no-data count, median, IQR/standard deviation for VV/VH
- raw provider request/response and SHA-256

### Provider processing facts to preserve
Sentinel Hub's Sentinel-1 GRD processing chain documents calibration and thermal-noise removal, with optional speckle filtering, radiometric terrain correction and orthorectification. The current connector requests GAMMA0_TERRAIN and orthorectification, but does not explicitly configure a speckle filter. The report must state the exact provider configuration, not imply a speckle filter was applied.

### Acquisition attribution blocker
The Statistical API aggregates statistics over requested temporal intervals and mosaics data for each interval. A daily P1D interval is not, by itself, proof that a row represents one individual acquisition. The current application separately queries the catalogue, selects an orbit, then maps daily statistics to catalogue dates. Its Statistics API request does not constrain the selected relative orbit. Do not assign a catalogue orbit to an interval merely because the dates match.

The Copernicus catalogue exposes relative-orbit metadata. Sentinel Hub's documented Sentinel-1 dataFilter fields include orbit direction and acquisition mode, but the relative orbit is not documented as a standard Statistics API filter. A product-specific extraction route or a tested scene-selection/evalscript method is required before an observation can be labelled orbit-specific. If that cannot be demonstrated, mark the observation as orbit-unresolved and exclude it from orbit-specific classification.

### Spatial resolution
Sentinel-1 IW GRD high-resolution product nominal resolution is approximately 20 m × 22 m, with pixel spacing approximately 10 m × 10 m. Pixel spacing must not be described as effective spatial resolution. Flag fields whose width/area is small relative to effective resolution; use complete polygon and inward-buffer sensitivity analyses.

## Sentinel-2 L2A

### Indices
- NDVI = (B08 − B04) / (B08 + B04)
- NDMI = (B08 − B11) / (B08 + B11)
- NDRE = (B8A − B05) / (B8A + B05)
- EVI = 2.5 × (B08 − B04) / (B08 + 6 × B04 − 7.5 × B02 + 1)
- SAVI = 1.5 × (B08 − B04) / (B08 + B04 + 0.5)
- NDWI (McFeeters) = (B03 − B08) / (B03 + B08)
- MNDWI = (B03 − B11) / (B03 + B11)

Band-resolution harmonization/resampling must be documented, particularly where B11 (20 m) is combined with 10 m bands. NDWI/MNDWI are surface-water indicators, not universal water truth under a dense rice canopy.

### Conservative SCL policy proposal
Treat SCL classes 0, 1, 2, 3, 7, 8, 9, 10 and 11 as invalid/uncertain for the primary clear-surface index statistics. Retain classes 4, 5 and 6 as valid surface classes, while preserving the class counts. Class 2 (dark-area pixels) is excluded conservatively because it can include shadow-like pixels. Class 7 (unclassified) is not treated as clear.

This is a versioned screening policy, not a Verra-prescribed mask. Test the effect of this policy against alternate masks and report field-level valid-pixel coverage. Never return masked pixels as numerical zero and then include those zeros in summary statistics.

### Time semantics
P5D is a five-day aggregation interval, not a sensing timestamp. If the provider returns a composite interval rather than per-product acquisition records, label it as an interval composite and do not use it as an individual scene timestamp for sequence duration calculations.

## Rainfall

CHIRPS v3 Final is the proposed primary historical gridded rainfall context source:
- 0.05-degree grid over land
- CHIRPS is fundamentally a pentad and monthly product; those are the preferred time supports for the audit.
- CHIRPS v3 Final is produced monthly, typically in the third week of the following month.
- CC BY 4.0; attribution required.

**Important temporal qualification:** the CHC describes daily CHIRPS v3 files as derived from pentad totals. The `rnl` daily series partitions pentadal totals using ERA5 daily precipitation ratios; the `sat` series uses NASA IMERG Late V07 ratios. CHC cautions that daily date labels do not represent a uniform local-day observation window across all contributing station datasets. Therefore:
- use pentad totals as the primary rainfall context for 7–14-day screening;
- if daily CHIRPS is displayed, label the product type (`rnl` or `sat`), the disaggregation source and its derived status;
- never count daily CHIRPS rnl/sat values as independent station observations or independent corroboration.

CHIRPS v3 Preliminary is available two days after each pentad end and must be identified as preliminary; Final is preferable for retrospective audit work. GPM IMERG Final may be used as a comparison source; its grid is approximately 0.1 degree and its final research product has latency.

Neither gridded rainfall product is field-gauge evidence. Rainfall is contextual and cannot prove inundation or drainage.

## Location verification

### Candidate India reference sources

- Survey of India (SOI) publishes a Village Boundary Database, including a Telangana download. Its Online Maps Portal FAQ states that Administrative Boundary and Village Boundary products are free for all users subject to registration category and applicable policies. However, Survey of India data-sharing material also describes some village-boundary products as unverified on ground. The exact product, data epoch, accuracy metadata and current terms must be checked from the downloaded package before operational use.
- The Local Government Directory (LGD), Ministry of Panchayati Raj, publishes village, district and state codes and names, updated monthly. It is useful for administrative-name/code reconciliation, but it does not itself provide the village polygon geometry needed for point-in-polygon testing.

### Proposed location procedure

Use SOI village/district/state polygons as an administrative cross-check, and reconcile names/codes against a dated LGD snapshot. Report the source, data epoch, geometry version and any name/code crosswalk. Because the SOI village boundaries may be unverified on ground, the result is an administrative consistency check, not cadastral or field-boundary proof. A mismatch triggers NOT SUITABLE AS EVIDENCE until reviewed. If the exact package, terms or geometry cannot be verified, retain UNABLE_TO_VERIFY. Do not use commercial reverse-geocoding as the authoritative source. No paid service may be activated without user approval.

## Release gates

1. Demonstrate product-level sensing-time and relative-orbit attribution on a known field and date range.
2. Compare the Statistics API result with a product-level reference extraction.
3. Verify the dataMask behaviour with masked pixels and inspect the returned sample/no-data counts.
4. Validate SCL exclusion counts and water-index values on known clear/cloud/shadow/water samples.
5. Demonstrate complete KML polygon extraction and inward-buffer sensitivity.
6. Record all provider settings, request payloads, response hashes and software versions.
