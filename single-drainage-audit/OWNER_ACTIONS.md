# Owner intervention checklist

The developer can continue with code, schema, tests, methodology research and report architecture. The following actions require the account owner.

## Action 1 — Supabase Auth hardening (do now)

Project: `sixohrerrhocotvlnzaq`

Open Authentication settings in the Supabase dashboard:
1. Enable leaked-password protection.
2. Disable public sign-ups.
3. Disable anonymous sign-ins.
4. Keep email/password sign-in and email confirmation enabled.

The Supabase security advisor currently reports leaked-password protection as the remaining security warning. The application and database enforce the single authorized administrator, but the Auth provider settings above still need owner confirmation.

## Action 2 — Deploy the static intake app (after Action 1)

Deploy the contents of `single-drainage-audit/app/` to a static HTTPS origin. Record the exact origin (scheme + host + optional port). Do not publish any KML, provider credentials or service-role keys with the site.

## Action 3 — Deploy the new Cloudflare Worker (after Action 2)

Use `workers/eo-connector/DEPLOYMENT.md`.
The account owner must enter the Copernicus client ID/secret and the Supabase publishable key as Worker secrets, set the exact app origin in `ALLOWED_ORIGINS`, configure rate limiting, and deploy under the new Worker name. Do not overwrite the existing production Workers.

## Action 4 — Upload pilot evidence (when the intake app is available)

Only the owner uploads the original KML files. For each field:
- enter the verified auditor field reference;
- enter source-record village, district, state and crop;
- mark synthetic/demo records explicitly;
- do not infer identity from the filename.

The database preserves the original KML, its SHA-256 and an immutable PostGIS-validated geometry version.

## Action 5 — Project-specific Verra/VVB alignment (before operational audit use)

Provide the project start date, project description, monitoring plan, applicable methodology/version and any VVB monitoring/evidence requirements. These determine whether VM0051 v1.1 and VCS 5.0A/5.0B transition provisions apply to the actual project. The platform's VM0051 v1.1 register entry is a methodology reference, not a claim that the tool or its satellite screening procedure is Verra-approved.

## Action 6 — Report regression pack

Upload the exact WH-SYN-010 PDF reference if it is not already in the Library. The available WH-SYN-026 report can be used as a regression baseline. Keep both records watermarked DEMO - NOT FOR AUDIT USE.

No operational KML upload, paid data service, Cloudflare secret entry, Worker deployment or production release will be performed by the developer on the owner's behalf.
