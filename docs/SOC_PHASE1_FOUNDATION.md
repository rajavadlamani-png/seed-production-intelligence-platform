# Soil Carbon Intelligence — Phase 1 foundation

## Isolation and release boundary

This is a separate scientific capability alongside Single Drainage Audit (SDE). It shares field and boundary identifiers at the service-contract level, but does not require the SDE schema to be installed in every environment. It does not alter SDE calculations, run records, extraction functions, evidence tables, storage policies, PDF generation, or the current audit UI.

Phase 1 creates four additive `soc_*` tables only:
- `soc_assessments`: annual assessment with opaque UUID references to a field and a specific boundary version. The service layer must validate those identifiers against the configured field registry when available.
- `soc_baselines`: versioned baseline source snapshot, source provenance, source resolution, uncertainty and status.
- `soc_baseline_layers`: depth-resolved 0–30 cm soil properties with explicit unit and uncertainty metadata.
- `soc_model_versions`: model implementation/version/configuration registry.

All new tables have RLS enabled and no authenticated-user policies in this foundation migration, so authenticated access is denied by default. Authenticated direct mutations are revoked; service-role writes are reserved for trusted server-side ingestion. A user-facing SOC API must add reviewed authorization policies in a later phase. This migration does not depend on ANVORA-only schemas/helpers and does not change any existing SDE policy.

## Scientific scope

- Assessment depth: 0–30 cm.
- Reporting cadence: annual.
- Planned outputs: baseline SOC stock and modelled annual SOC change.
- SoilGrids or an alternative baseline provider must retain native source resolution and uncertainty. A coarse gridded source must not be presented as a field-level measurement.
- Source properties are stored with explicit units. SOC stock calculation is deliberately not embedded in this schema migration: unit conventions, layer harmonisation and coarse-fragment corrections must be validated before calculation is enabled.
- Sentinel-1/2 are supporting observations, not direct measurements of 0–30 cm SOC.
- RothC execution, monthly climate/management ingestion, annual results, scenario runs, dashboard and PDF are later phases.
- Every future output must be labelled as modelled and not laboratory verified until local validation exists. Modelled change is not a carbon-credit issuance or verification decision.

## Release checks required before merge/deployment

1. Migration applies cleanly to the repository's disposable local-stack database and to a separate SDE-enabled test database.
2. Confirm all four new tables have RLS enabled and expected grants/policies.
3. Confirm the migration creates no ALTER/DROP/CREATE OR REPLACE operations against any non-`soc_*` object.
4. Run existing frontend syntax, SDE smoke, migration smoke and Pages build/deploy checks unchanged.
5. Compare the live SDE tables, policies and key functions before/after any eventual production migration; they must be unchanged.

## Rollback

Do not use an automatic destructive rollback in production. If the feature is rejected before any SOC data is created, a separately reviewed rollback may drop only these four `soc_*` tables in dependency order. Never roll back or modify shared audit tables as part of SOC rollback.
