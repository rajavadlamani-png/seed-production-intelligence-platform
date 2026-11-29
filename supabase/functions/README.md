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
