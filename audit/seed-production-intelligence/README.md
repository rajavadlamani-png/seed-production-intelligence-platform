# ANVORA Audit Workbench — shared entry point

Entry URL:
`https://rajavadlamani-png.github.io/seed-production-intelligence-platform/audit/seed-production-intelligence/`

## Scope implemented in this phase

- Desktop-only audit selection screen.
- User can select Single Drainage, SOC, or Both.
- When Both is selected, the user can choose a combined-report preference or separate reports.
- Single Drainage selection opens the existing workbench at `/audit/`.
- Selecting Both clearly warns that only the existing Single Drainage module can currently be opened.
- SOC-only selection is marked as not yet available.
- No existing file directly under `/audit/` has been modified.

## Shared workflow target

The intended common workflow is:

1. Administrator sign-in.
2. Create or select audit/project reference.
3. Upload the original KML, preserve the source, calculate SHA-256 and preview/validate geometry.

The existing Single Drainage Workbench already implements its current authentication, project registration, KML intake and SDE PDF report workflow. This phase links to that existing workbench; it does not duplicate or change its implementation.

## Not yet implemented

The following are intentionally not represented as operational:

- SOC audit processing or SOC results.
- SOC-specific backend tables/storage and audit-run lifecycle.
- SOC PDF report generation.
- A combined PDF containing both SDE and SOC findings.
- Two independent reports generated from a single dual-audit run.
- A unified sign-in/project/KML intake session shared technically between the two modules.

The report preference is currently a UI selection only; it is not persisted or passed into the existing SDE workbench. The current SDE report generator continues to produce the existing Single Drainage report only.

## Dependencies before enabling SOC and dual-audit reporting

1. Approve the SOC methodology and define its analytical inputs, baseline, assumptions, uncertainty and validation rules.
2. Define the SOC data model and backend isolation/access policy. The KML remains the only user-uploaded field input; other datasets must be system-side sources.
3. Connect SOC audit runs to the common field/project identity and preserve the original KML provenance.
4. Define the SOC report content and then extend report orchestration to support separate or combined outputs without changing the evidentiary meaning of either audit.
5. Test authentication, KML reuse, access controls, run isolation, report reproducibility and failure handling.

## Preservation boundary

All new files for this phase are contained in `/audit/seed-production-intelligence/`. The existing Single Drainage Workbench files directly under `/audit/` remain unchanged.
