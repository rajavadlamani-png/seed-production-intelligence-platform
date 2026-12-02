# SOC Phase 3 — OpenLandMap-soildb free baseline adapter

## Decision and source

The provisional free baseline source is OpenLandMap-soildb, distributed under CC BY 4.0. This implementation targets its 30 m soil organic carbon density product for the 0–30 cm depth interval and the 2020–2022+ temporal product.

Official references:
- Dataset repository and layer description: https://github.com/openlandmap/soildb
- Data description paper: https://doi.org/10.5194/essd-18-989-2026
- Resulting data products: https://doi.org/10.5281/zenodo.15470431
- STAC catalogue: https://stac.openlandmap.org

The provider documents SOC density in kg/m3, SOC content in g/kg and fine-earth bulk density as separate products. The SOC-density product is already derived using SOC content, bulk density and coarse-fragment volume fraction. Therefore, when using the published SOC-density layer, do not multiply by bulk density again and do not apply a second coarse-fragment correction.

## What this increment implements

`soc/openlandmap-adapter.js` accepts physical SOC-density pixel values after a raster reader has decoded the source scale/offset. It validates the provider, product, units, 0–30 cm depth, 30 m native resolution, temporal period, dataset version, retrieval time, source reference and CC BY 4.0 licence.

For intersecting pixels, it computes an area-weighted mean SOC density using each pixel's polygon-overlap area. It records valid coverage against the supplied field area and withholds the baseline stock if the caller-defined minimum coverage is not met.

Stock conversion:

`SOC stock (t C/ha) = mean SOC density (kg C/m3) × 0.30 m × 10,000 m2/ha ÷ 1,000 kg/t`

This simplifies to `mean SOC density × 3` for the 0–30 cm interval.

Estimated field carbon is the per-hectare stock multiplied by field area in hectares. It is a modelled/grid-supported estimate, not a laboratory measurement.

## Important scientific limitations

- The 30 m mean prediction is not accompanied by a 30 m prediction interval. The provider documents lower/upper prediction intervals at 120 m. This adapter explicitly reports uncertainty as unavailable at 30 m; it does not invent or downscale an interval.
- The 30 m grid does not guarantee independent 30 m field accuracy. A small field may intersect only one or a few grid cells.
- The product is a modelled spatial baseline for 2020–2022+, not an annual time series for every year.
- This adapter does not infer a measured baseline, carbon-credit eligibility or verified change.
- The adapter does not fetch COGs, decode raster scale/offset, perform polygon/raster intersection or read STAC assets. Those require a separately implemented and tested geospatial reader/runtime. Inputs to this module must already be decoded physical pixel values and accurate pixel-overlap areas.
- No Sentinel-1/2 value is used as a direct SOC measurement.
- No paid data source is used.

## Provenance retained

The adapter requires provider, product, physical units, depth interval, native resolution, temporal period, dataset version, retrieval timestamp, source reference and licence. It also records the area-weighting transformation and stock conversion method in the result.

## Test coverage

`soc/openlandmap-adapter.test.cjs` tests:
- metadata validation;
- area-weighted mean and 0–30 cm stock arithmetic;
- field carbon scaling by area;
- insufficient spatial coverage withholding;
- unsupported units/depth/resolution/licence;
- invalid density and duplicate/overlapping pixel area safeguards.

A passing arithmetic test does not validate the upstream map's accuracy or the raster reader.

## Non-disruption boundary

This increment is SOC-only. It does not modify the Single Drainage Audit, existing UI, PDF reports, production tables, policies or existing platform data. It adds no database migration and performs no deployment. No external data are fetched into production by this code.
