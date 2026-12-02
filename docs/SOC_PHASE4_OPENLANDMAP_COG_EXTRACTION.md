# SOC Phase 4 — OpenLandMap COG and field-boundary extraction

## Scope

This increment adds a server-oriented COG reader interface and a tested spatial extraction core. It consumes the registered KML boundary after conversion to GeoJSON and OpenLandMap SOC-density COG asset metadata. It does not modify the existing drainage audit or KML registration flow.

## Source constraints

OpenLandMap-soildb describes a 30 m SOC-density mean product in kg/m³ for 0–30 cm and a 2020–2022 time block. The source README states that mean predictions are available at 30 m and prediction intervals only at 120 m. Zenodo archives the uncertainty mosaics at 120 m; finest-resolution mean layers are accessed through the OpenLandMap S3/STAC links.

References:
- https://github.com/openlandmap/soildb
- https://docs.openlandmap.org/020-stac.html
- https://essd.copernicus.org/articles/18/989/2026/
- https://doi.org/10.5281/zenodo.15471027

## Raster extraction contract

`soc/openlandmap-cog.js` accepts one or more trusted STAC-derived COG asset descriptors. Each descriptor must include:
- HTTPS href hosted by an allowlisted OpenLandMap host;
- EPSG:4326;
- explicit raster scale and offset from the asset's raster-band metadata;
- explicit nodata value;
- dataset version.

The raster reader is injected. In the Deno Edge Function, use a Cloud-Optimized GeoTIFF reader that supports HTTP byte-range reads. The extraction core reads only the pixel window intersecting the field bounding box, then computes pixel-by-pixel polygon overlap.

## Geometry and area

`soc/openlandmap-geometry.js` validates Polygon/MultiPolygon GeoJSON, supports interior rings (holes), computes spherical area and clips rings against each pixel rectangle. Each pixel's overlap area is calculated on the WGS84 sphere. Valid SOC density is area-weighted by polygon/pixel overlap, rather than by pixel count or bounding-box area.

The field carbon estimate is:
- mean SOC density (kg C/m³) × 0.30 m × 10,000 m²/ha ÷ 1,000 kg/t = t C/ha;
- field carbon (t C) = t C/ha × field area (ha).

The product is SOC density already derived using SOC content, bulk density and coarse-fragment volume fraction. Do not apply bulk density or coarse-fragment correction a second time.

## Limitations and gates

- This module expects asset URLs and raster-band scale/offset/nodata metadata already resolved from a trusted OpenLandMap STAC record. It does not yet crawl the static STAC catalog or resolve all intersecting tile items automatically.
- The GeoTIFF reader must expose the source image bounds, dimensions, EPSG code and a windowed first-band read. Production integration must pin and verify the chosen reader version.
- Current spatial implementation supports north-up EPSG:4326 rasters only. Other CRSs, rotated rasters, dateline-crossing geometries and overlapping/duplicate tile assets must be rejected or separately implemented.
- The function returns coverage and pixel counts; it does not invent missing values. A caller must set and justify the minimum valid coverage threshold.
- Prediction intervals are not available at 30 m. The output flags uncertainty as unavailable at that resolution; 120 m intervals must not be downscaled and described as 30 m uncertainty.
- The output is a modelled grid baseline, not laboratory verified and not a carbon-credit determination.

## Test coverage

Synthetic tests cover polygon area, polygon holes, pixel clipping, raster window selection, area-weighted pixel values, SOC stock conversion, uncertainty labelling and rejection of non-OpenLandMap URLs.

## Release boundary

SOC-only code, documentation and tests. No UI wiring, database migration, database writes, production deployment or staging action is included. PR is stacked on Phase 3 and should only be merged after earlier SOC PRs are integrated.

## Authenticated Edge Function

The function at `supabase/functions/soc-baseline-extract/index.ts` uses the pinned `geotiff@2.1.3` reader and requires a valid Supabase user JWT. It accepts the field GeoJSON, resolved COG descriptors and a minimum coverage threshold. It reads COG byte ranges through the GeoTIFF reader, processes the intersecting pixel window and returns a result marked `NOT_PERSISTED`. It does not write to the database.

The SOC-only GitHub workflow type-checks this Edge Function with Deno and runs the synthetic polygon/COG tests. The function is configured with JWT verification but is not deployed or wired to the frontend by this PR.

## Runtime and geometry safeguards

- COG descriptors must use HTTPS on the OpenLandMap STAC/S3 hosts and explicitly provide scale, offset and nodata metadata; the function does not guess raster scaling.
- The internal GeoTIFF CRS must be EPSG:4326 and the native pixel transform must be north-up at 0.00025 degrees in both axes.
- Polygon holes are subtracted from pixel overlap. Polygon/MultiPolygon geometry is handled in WGS84.
- Duplicate/overlapping tile coverage that exceeds the field area is rejected.
- This version does not support rotated rasters, alternative CRS, antimeridian-crossing polygons or automatic STAC catalogue traversal. These are withheld rather than silently approximated.

# SOC Phase 5 — STAC discovery and registered-field integration

## Source-derived STAC selection

The endpoint now discovers the source asset from the public OpenLandMap static STAC catalogue at:
`https://s3.eu-central-1.wasabisys.com/stac/openlandmap/catalog.json`

It resolves the `oc_iso.10694.1995.mg.cm3` collection, follows its item links and selects the 30 m mean SOC-density asset for 0–30 cm and 2020–2022. The asset must expose raster-band scale, offset and nodata, plus EPSG:4326 projection metadata. Missing or ambiguous metadata stops processing. The version is taken from the published asset key, not hard-coded in the result.

This selection is consistent with OpenLandMap-soildb documentation describing SOC density in kg/m³, a 30 m mean product, and prediction intervals only at 120 m. The STAC documentation identifies the static catalogue and recommends STAC discovery for current asset URLs.

## Registered field and tenant authorization

The request now accepts a registered `fieldId`, not client-supplied geometry or arbitrary raster URLs. The Edge Function:
1. validates the Supabase user session;
2. checks active company membership;
3. loads the field record only within that company;
4. resolves the authoritative imported KML boundary through the existing `resolve_s1_kml_boundary_for_beta_field` RPC;
5. uses the returned boundary version and source reference for provenance;
6. discovers the OpenLandMap source asset and calculates the baseline.

No geometry is accepted from the browser. The minimum valid coverage threshold is currently fixed at 95% in the server function. Insufficient coverage withholds the stock estimate.

## Output and persistence boundary

The response includes the STAC collection/item/asset identifiers, dataset version, source licence, retrieval timestamp, field record, boundary version, and SHA-256 hash of the resolved boundary geometry. Results remain `NOT_PERSISTED`; this increment does not create or update database records.

## Known technical limitations

- STAC selection currently targets the explicitly documented global 2020–2022 30 m mean SOC-density asset. It fails closed if the catalogue structure, item count, asset key or band metadata differs.
- The extractor currently supports north-up EPSG:4326 COGs with 0.00025-degree pixels. It does not support rotated rasters, alternative CRSs, dateline-crossing fields or multiple overlapping tile mosaics.
- The 30 m mean surface is not accompanied by 30 m prediction intervals. Uncertainty is therefore explicitly unavailable at 30 m.
- The output is a gridded model baseline, not a field laboratory measurement, repeated annual SOC monitoring result or carbon-credit quantification.

## Test coverage added

Synthetic STAC tests verify collection/item/asset traversal, scale/offset/nodata/projection extraction, version identification and rejection of off-host asset links. Existing COG polygon-overlap tests and Deno type-check remain in the SOC workflow.

## Release boundary

No frontend wiring, database writes, schema changes, SDE modifications, migration, staging operation or deployment. The new endpoint reads the existing registered-field boundary but does not change its registration or audit lifecycle.
