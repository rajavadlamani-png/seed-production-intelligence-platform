# Single Drainage Audit Workbench

Standalone, evidence-preserving screening workbench for assessing satellite observations that may be consistent with surface-water recession / non-inundation in rice fields.

## Status

**Development scaffold — not an operational Verra monitoring or verification tool.** No field evidence has been imported, no satellite extraction has been run from this project, and no result is approved for crediting or VVB submission.

## Design principles

1. Keep original KML and provider payloads immutable; store SHA-256 hashes and processing provenance.
2. Separate measured, provider-derived, model-inferred, user-reported and missing information.
3. Never describe Sentinel-1/2 alone as proof of drainage, soil dryness, water-table depth, farmer action or methodology compliance.
4. Do not combine Sentinel-1 relative orbits / pass directions without a separately validated normalization procedure.
5. Use actual sensing timestamps and acquisitions; never manufacture daily observations by interpolation.
6. A classification configuration is versioned and frozen before an audit run.
7. Reports are reproducible from a frozen evidence snapshot and configuration.
8. Keep the standalone project independent of Beta field records and Live Grower Master.

## Methodology alignment

The methodology register uses Verra VM0051 v1.1 as the current rice-management reference because Verra lists it as active from 14 July 2026. This is a **reference mapping only**. Applicability to any particular carbon project, monitoring parameter, project description or monitoring plan remains NOT_ASSESSED until the project documents and applicable VVB requirements are reviewed.

The software is an evidence-management and screening aid. It does not amend VM0051, replace required field monitoring, calculate emission reductions, or confer Verra / ICVCM approval.

## Structure

- config/: versioned, pre-registration screening configuration.
- src/: deterministic sequence and observation utilities.
- test/: synthetic unit tests; these are software tests, not scientific validation.
- docs/: methodology and implementation records.

## Local tests

Run with Node.js:

    node --test single-drainage-audit/test/*.test.mjs

No third-party package is required for the sequence-engine tests.
