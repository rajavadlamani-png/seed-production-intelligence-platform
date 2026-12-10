# Single Drainage Audit Workbench

An isolated, evidence-first workbench for screening rice-field surface-water recession and non-inundation signatures using satellite observations and contextual records.

## Scope and non-claim

This system is an evidence-screening and audit-support tool. It does not certify drainage, soil saturation, water-table depth, methane reduction, methodology compliance, or credit issuance. The applicable project description, monitoring plan, methodology version, source records and validation/verification body (VVB) determine what is acceptable for a particular project.

## Methodology register

- Primary rice-system reference: Verra VM0051 v1.1, Improved Management in Rice Production Systems (active 14 July 2026).
- VCS program version is separately configurable per project and monitoring period. Verra's published transition update moves the general VCS Version 5 effective date to 1 July 2027; applicability depends on project circumstances and the relevant effective-date provisions.
- VM0051 is a methodology reference, not an endorsement or approval of this software.

## Initial screening configuration (engineering proposal, not methodology-prescribed)

- Target: satellite-observable surface-water recession / non-inundation-compatible signature.
- Operational duration window: 7–14 calendar days, configurable and versioned.
- Never infer subsurface soil dryness or water-table depth from Sentinel-1/2 alone.
- Keep Sentinel-1 relative orbit, pass direction and platform series separate until cross-orbit normalization is validated.
- Use actual sensing timestamps and acquisition-specific provenance; do not treat daily or P5D aggregation intervals as acquisition times.
- Sentinel-2 cloud/shadow/invalid-pixel masks are evaluated at field level. Scene cloud percentage is not a substitute.
- Rainfall is contextual evidence, not field-scale proof. CHIRPS v3 is proposed as the primary historical gridded source (0.05-degree grid, CC BY 4.0); GPM IMERG Final may be used as an independent comparison. Spatial representativeness and data latency must be disclosed.
- Evidence grades: Not supported / Possible / Probable / Satellite-consistent. None means proven or confirmed drainage.

## Repository structure

- `src/detection/`: deterministic, versioned sequence logic.
- `tests/`: synthetic sequence and probability tests.
- `database/`: reviewed SQL migration source for the separate Supabase project.
- `methods/`: methodology register and auditor-facing method note.

## Deployment boundary

No provider credentials, service-role keys, or personal secrets belong in this repository. Cloudflare secrets must be configured by the account owner. Production deployment is blocked until provider extraction provenance, security, test fixtures, and VVB-facing limitations are reviewed.

## Browser intake

Open `app/index.html` from a static web host. The app uses the Supabase Auth and REST endpoints directly with the project's publishable key; no service-role key is present in browser code. The authenticated user is checked against the configured administrator UID, and database/storage RLS independently enforces the same identity.

The intake release:
- accepts original `.kml` files up to 25 MB;
- calculates SHA-256 in the browser;
- parses Polygon/MultiPolygon rings and shows a preview;
- uploads the original file unchanged to the private `audit-evidence` bucket;
- creates an immutable boundary version;
- uses the PostGIS trigger to validate topology and recompute area, bbox and vertex count;
- labels administrative location as `UNABLE_TO_VERIFY` until an approved boundary source is configured.

The browser-computed area is only a preview. The database's PostGIS geography area is authoritative for the stored geometry record.

## Current owner actions

Before using the intake app:
1. Enable Supabase leaked-password protection.
2. Confirm public sign-ups and anonymous sign-ins are disabled; email/password sign-in and email confirmation remain enabled.
3. Deploy the static app to a known HTTPS origin and set that exact origin in the new Cloudflare Worker allowlist.
4. Enter Copernicus credentials and the Supabase publishable key as Cloudflare Worker secrets.
5. Do not upload operational KML until the user has confirmed that the field identifiers and administrative labels are genuine and not synthetic.
