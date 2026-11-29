# SDE Copernicus Edge Functions — deployment snapshot

This directory records the SDE Edge Function source retrieved from the dedicated SDE Supabase project on 2026-11-29. During repository review, the Sentinel-1 snapshot received two source-control corrections: a duplicate top-level constant was removed, and the final run update no longer rewrites immutable worker_versions metadata. Provider attribution was also corrected to describe the direct Sentinel Hub call. These repository corrections have not been deployed to Supabase; the table below records the original deployed versions and hashes. The files do not deploy anything by themselves.

| Function | Supabase version | Status at capture | verify_jwt | Deployment source SHA-256 |
|---|---:|---|---|---|
| `sde-sentinel1-extract` | 9 | ACTIVE | true | `aede2a8f4a1bce3501ef5bfea0311c66f4800bf61ec9e10a35b0a0bc1bbf6a9d` |
| `sde-sentinel2-extract` | 7 | ACTIVE | true | `c670b78dac678b6ad9bcee217c1f6e6d52d0b2bf6660df427d101e18889eadb5` |

## Credentials

The functions read `COPERNICUS_CLIENT_ID` and `COPERNICUS_CLIENT_SECRET` from Supabase Edge Function secrets. Secret values are not stored in this repository.

## Scope

- Dedicated SDE Supabase project only.
- No changes to Beta or Production.
- No database migrations, secrets, or deployments are performed by this source sync.
- This snapshot does not assert that a live Sentinel-1/Sentinel-2 extraction test has passed. Runtime verification remains separate.
