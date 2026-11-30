# SDE Copernicus Edge Functions — deployment snapshot

This directory records the SDE Edge Function source retrieved from the dedicated SDE Supabase project on 2026-11-29. During review, both extraction functions were corrected to type-check, preserve immutable run metadata, attribute the direct Copernicus provider accurately, and send only the documented input/aggregation/calculation payload to Sentinel Hub. The audit interface now displays Sentinel-2 aggregation dates and numeric index values. The corrected functions were deployed to the dedicated SDE Supabase project on 2026-11-29.

| Function | Supabase version | Status at capture | verify_jwt | Deployment source SHA-256 |
|---|---:|---|---|---|
| `sde-sentinel1-extract` | 10 | ACTIVE | true | `4071fa256849dbec344ad9d89652e833b3ffee4c755307b78deb36b6a1a65154` |
| `sde-sentinel2-extract` | 8 | ACTIVE | true | `b6aad711926888099558dc78417e154b1e1c9c3eca33cea508355b17707831c2` |

## Credentials

The functions read `COPERNICUS_CLIENT_ID` and `COPERNICUS_CLIENT_SECRET` from Supabase Edge Function secrets. Secret values are not stored in this repository.

## Scope

- Dedicated SDE Supabase project only.
- No changes to Beta or Production.
- No Beta or Production function, database, secret, or deployment was changed.
- SDE extraction runtime still requires a live authenticated run from the Audit interface; CI and deployment status alone do not prove provider observations were returned.


## 2026-11-30 diagnostic and coverage correction (proposed)

- Sentinel-1 now follows the proven Beta Field Application request contract: one full-period ANVORA Worker request, daily aggregation, and the complete imported KML polygon. The single raw request/response is retained privately with SHA-256; the run summary records per-catalogue-date matching status and references to that evidence. Returned daily intervals are matched to catalogue acquisition dates, and unmatched dates remain explicit.
- Sentinel-2 coverage now uses the provider's reported polygon geometry pixel count as the denominator when available. Provider raster sample/no-data counts are retained separately in metadata; the geometry no-data count is derived from geometry pixels minus valid pixels. If geometry pixel count is absent or inconsistent, coverage is left unavailable and an explicit quality flag is recorded.
- Coverage flags are operational screening labels only: below 50% is LOW_VALID_PIXEL_COVERAGE_LT_50_PERCENT; 50% to below 80% is LIMITED_VALID_PIXEL_COVERAGE_50_TO_80_PERCENT. They are not calibrated scientific thresholds and do not establish data suitability for a drainage finding.
- The printable evidence report displays valid pixels, no-data pixels, valid coverage and quality flags.
- These changes are scoped to the dedicated SDE project. No schema, access policy, credentials, Beta or Production changes are intended.
