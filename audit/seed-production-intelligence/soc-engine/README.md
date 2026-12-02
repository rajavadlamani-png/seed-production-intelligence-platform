# SOC Audit Engine — development contract

## Scope

- Field depth: **0–30 cm**.
- Assessment cadence: **annual**.
- User-provided field input: **original KML only**.
- Required outputs: a spatially aggregated baseline SOC stock and a separately labelled modelled SOC change.
- No mobile workflow, spreadsheets, manual soil inputs, field GPS visits, photos or field questionnaires.
- The Single Drainage Workbench and its database tables/functions are not modified by this SOC extension.

## Baseline source selected for the prototype

OpenLandMap-soildb, collection:

`oc_iso.10694.1995.mg.cm3`

This is the SOC density product in kg C/m³. The selected 0–30 cm mean asset is the 30 m COG:

`oc_iso.10694.1995.mg.cm3_m_30m_b0cm..30cm`

The provider's p16 and p84 contextual layers are 120 m assets:

- `oc_iso.10694.1995.mg.cm3_p16_120m_b0cm..30cm`
- `oc_iso.10694.1995.mg.cm3_p84_120m_b0cm..30cm`

The 120 m uncertainty layers must not be described as 30 m per-pixel uncertainty or as a field-level confidence interval. The mean 30 m layer and 120 m uncertainty layers remain separate in the result record.

The currently indexed STAC item is:

`oc_iso.10694.1995.mg.cm3_20200101_20211231`

Its actual temporal metadata must be read from the STAC item at run time and recorded in the report. Do not relabel it as 2020–2022 unless the STAC item used for that run explicitly reports that period. The STAC collection and item may change; retain the exact item ID, asset hrefs, metadata, and processing date for reproducibility.

## Spatial aggregation and stock calculation

1. Read the full registered KML polygon and the immutable source SHA-256 from the shared field/boundary record.
2. Intersect raster pixels with the KML polygon in an equal-area projection.
3. Compute the SOC-density mean weighted by the actual polygon/pixel intersection area.
4. Valid-data coverage is valid intersected area divided by total field area.
5. **Minimum valid coverage: 95%.** If coverage is below 95%, block the field baseline result; do not extrapolate across no-data pixels.
6. For a valid 0–30 cm SOC-density mean:

   `SOC stock (t C/ha) = SOC density (kg C/m³) × 0.30 m × 10`

7. The valid-area stock total is integrated only across valid pixel/polygon intersections. The whole-field total is withheld unless valid raster coverage is complete; the 95% threshold permits a provisional density baseline, not extrapolation into the remaining no-data area.
8. Do not apply a second bulk-density or coarse-fragment correction: the selected SOC-density layer already represents density derived from SOC content, fine-earth bulk density and coarse fragments.

The 30 m layer's mean SOC density is the baseline source. Provider p16/p84 values at 120 m are retained as contextual uncertainty only. A field-level uncertainty interval requires a separately defined spatial aggregation and uncertainty propagation method; do not invent one.

## Modelled annual change

RothC is the candidate annual SOC model from the earlier design discussion, not yet an approved or validated production model. It requires monthly soil/climate/cover and carbon-input/management information. Because the user supplies KML only, all other inputs must be system-sourced and each source, period, spatial resolution, assumptions and quality flag must be retained.

Do not infer management practices or carbon inputs as facts from satellite imagery. Where management/carbon-input variables cannot be supported by a validated system-side source or defensible assumption, the run must be flagged or blocked rather than silently filled.

The prototype must keep these outputs distinct:

- OpenLandMap modelled baseline stock (0–30 cm).
- RothC modelled annual SOC stock and change.
- Any future laboratory-measured SOC stock (not part of this KML-only workflow).
- Any carbon-credit or verified-removal claim (not produced by this workbench).

No modelled change is a verified removal, methodology-compliant result or credit-eligible quantity by itself. Sampling design, local calibration, model validation, uncertainty propagation, attribution and permanence/reversal treatment remain necessary before such claims.

## RothC input contract and readiness gate

The current input contract is intentionally conservative. It requires six static records (clay percentage and the initial DPM, RPM, BIO, HUM and IOM pools) plus 12 monthly records for each of seven variables: rainfall, open-pan evaporation, mean air temperature, plant carbon input, FYM/organic-amendment carbon input, binary plant cover and DPM/RPM ratio. Each accepted record must have the exact period, unit, a numeric value, an HTTP(S) source URI, a 64-character SHA-256, a non-placeholder source name and quality status `AVAILABLE`. Duplicate, missing, unverified or out-of-range values block readiness.

The baseline's total SOC stock does **not** supply the initial RothC pool partition. The current KML-only workflow also has no validated source for field-specific residue returns, manure additions, irrigation or DPM/RPM ratios. Satellite vegetation indices may be retained as supporting observations, but are not silently converted into verified plant cover or carbon inputs.

### Source adapter status

- **NASA POWER Monthly API:** the browser adapter retrieves monthly PRECTOTCORR and T2M for the previous completed calendar year at one representative coordinate derived from the registered KML. PRECTOTCORR is treated as a monthly mean daily rate (mm/day) and multiplied by calendar-month days to derive monthly rainfall (mm); T2M remains °C. All 24 variable-month records retain the request URL, API version, raw value/unit, conversion, response hash and missing-data status. The point is a planar longitude/latitude centroid proxy, not a field-polygon climate average. The adapter does not supply open-pan evaporation, and local suitability/QA remain unvalidated. [NASA POWER Monthly API documentation](https://power.larc.nasa.gov/docs/services/api/temporal/monthly/) and [parameter groups](https://power.larc.nasa.gov/docs/methodology/data/sources_hydrology/).
- **ISRIC SoilGrids:** the REST API is currently paused, while ISRIC documents WCS for spatial subsets. The three 250 m clay mean layers cover 0–5, 5–15 and 15–30 cm; mapped g/kg values are converted to conventional percent using the documented factor of 10. The browser adapter requests a field-bounding subset in EPSG:4326 and asks for EPSG:54009 Mollweide output, a supported SoilGrids WCS projection. It checks the returned CRS and NoData metadata, area-weights pixel intersections against the registered KML polygon, combines the three layer means by depth thickness, and blocks the result if any layer has less than 95% valid field-area coverage. Synthetic GeoTIFF-adapter tests are authored but not executed; live WCS CORS, returned TIFF metadata, CRS reprojection, axis labels and coverage IDs still require browser testing. SoilGrids is a modelled prediction, not a laboratory measurement. [SoilGrids WCS guidance](https://docs.isric.org/globaldata/soilgrids/wcs.html), [supported output projections](https://docs.isric.org/globaldata/soilgrids/SoilGrids_faqs_02.html), and [clay layer units/depths](https://docs.isric.org/globaldata/soilgrids/SoilGrids_faqs_01.html).
- **Copernicus vegetation indices:** NDVI is a vegetation observation, not a direct measure of crop residue carbon, manure, or RothC DPM/RPM. Product temporal coverage and resolution must be checked before use; some global products documented by Copernicus end in 2020. [Copernicus NDVI product documentation](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/clms/bio-geophysical-parameters/vegetation/vegetation-indices/ndvi_global_1km_10daily_v3.html).

The report centre's **Assess RothC input readiness** action records a blocked model-run assessment and the missing-input list. The separate **Fetch NASA POWER climate inputs** action retrieves the previous complete calendar year and persists rainfall and mean-temperature point-proxy observations. Missing provider values are persisted as `MISSING`, never zero. Re-fetching updates matching variable/month rows instead of creating duplicates. The climate adapter has deterministic synthetic-response tests, but live browser retrieval and local spatial/temporal QA still require owner testing. Neither action fills missing evaporation or management data, runs RothC, or calculates annual SOC change. Even a structurally complete manifest remains gated on a separately implemented and validated model runner. The input contract is versioned as `rothc-input-contract-0.1.0`.

RothC input requirements are based on the [Rothamsted summary data requirements](https://www.rothamsted.ac.uk/sites/default/files/Documents/summary_data_requirements.pdf) and the [FAO GSOCseq RothC technical manual](https://fao-sid.github.io/GSOCseq/the-rothc-model.html). The implementation contract is not a claim of local calibration or validation.

## Report design

The SOC report must contain:

- Project, field reference, KML filename, boundary version and source SHA-256.
- Exact OpenLandMap collection, STAC item, asset identifiers, temporal extent and provider metadata.
- 0–30 cm baseline SOC density and stock, units and area-weighting method.
- Valid-data coverage and the 95% coverage gate outcome.
- Separate 120 m p16/p84 contextual uncertainty disclosure.
- Model name/version, annual assessment year, monthly system-side input provenance, model configuration hash and modelled change.
- Missing data, assumptions, quality flags, uncertainty and limitations.
- Explicit statement that this is modelled evidence, not a laboratory measurement, independent verification or carbon-credit issuance opinion.

## Implementation status

- KML-only shared intake and SOC request registration: frontend implementation on development branch.
- SOC-specific database schema: migration draft only; not applied.
- OpenLandMap STAC asset contract and SOC stock/coverage calculation primitives: implemented with unit-test files. A no-data extrapolation issue was corrected: valid-area stock is integrated only over observed valid area, and a whole-field total is withheld unless coverage is complete.
- OpenLandMap STAC item retrieval, COG window reading, 30 m pixel/polygon intersection in EPSG:6933, 95% coverage gating, and raster/config/source-geometry provenance hashing: initial engine implementation added in `baseline-processing.js`. Geographic edges are densified to a 5 m target segment length before projection; this is a numerical approximation, not a mathematically exact curved-edge intersection.
- Processing currently supports north-up single-band COGs whose CRS is explicitly identified as EPSG:4326 or EPSG:6933. Missing CRS/scale metadata, unsupported CRS, rotated or west-up grids, antimeridian-crossing extents and oversized raster windows fail closed. The supplied resolved asset must match the exact STAC item passed to the processor.
- The processor has unit-test source for holes, multipolygons, partial pixel intersections, a synthetic one-pixel raster adapter, no-data coverage blocking, missing STAC scale, low coverage and duplicate-area detection. These are deterministic software fixtures, not independent validation of the provider's real COG values. Test execution is still pending. The dependency-light calculation and STAC contract tests can be run with `npm run test:core`; the full raster processor suite requires the declared geospatial dependencies and can be run with `npm test`. This environment has no installed Node dependencies and outbound DNS resolution for the STAC host failed, so neither dependency installation nor live COG range-read/CORS validation could be completed.
- The report centre now exposes an administrator-triggered browser baseline run. It fetches the registered boundary geometry, resolves the STAC item, reads the intersecting COG window, computes the 30 m mean-layer baseline and writes a provenance-rich `soc_baseline_results` record, then updates the request status. This path requires the SOC migration to be applied first and a browser that can load the pinned esm.sh modules and make CORS/range requests to the STAC/COG host. It has not yet been live-tested. Processing runs in the administrator's browser; it is not a server-side job runner. Node dependencies are pinned to exact versions and the workbench HTML contains an import map for `geotiff@2.1.3`, `proj4@2.11.0` and `polygon-clipping@0.15.7`, served as browser ESM by esm.sh. This follows the CDN's documented import-map approach. It introduces a runtime dependency on esm.sh; package delivery, browser CORS and COG range access still require a live browser test.
- Field-level p16/p84 contextual extraction from the 120 m assets is not yet implemented; those values must not be inferred from the 30 m mean layer.
- RothC input contract and readiness assessment: implemented as a fail-closed structural gate with unit, period, source URI, SHA-256, quality-status, duplicate and range checks. The report centre can save a blocked readiness assessment against the existing model-run table. No live monthly data adapters or model execution are implemented.\n- Candidate source assessment: NASA POWER monthly rainfall and temperature and SoilGrids 0–30 cm clay have initial browser adapters, but both remain unverified against live services and local suitability. Copernicus NDVI remains supporting evidence only and is not mapped to RothC cover or carbon-input variables.
- RothC system-side input acquisition, spatial aggregation, local calibration, initial-pool derivation and model execution: not implemented. RothC input contract and NASA POWER adapter tests are authored but not executed.
- SOC PDF report generator, combined PDF composition and separate-report orchestration: implemented to consume completed saved results; live generation remains gated on the SOC data pipeline and database migration.
- No production deployment is performed from this branch.
