# EO connector deployment checklist

**Do not deploy until the extraction semantics and application integration tests pass.** This Worker is a new isolated connector; it does not replace either existing production Worker.

## Cloudflare configuration

1. Copy `wrangler.example.toml` to `wrangler.toml`.
2. Set `ALLOWED_ORIGINS` to the exact origin of the deployed audit application (scheme + host + optional port; no path; no wildcard).
3. Add the following secrets in Cloudflare Worker settings or with Wrangler:
   - `COPERNICUS_CLIENT_ID`
   - `COPERNICUS_CLIENT_SECRET`
   - `SUPABASE_PUBLISHABLE_KEY`
4. Do not add a Supabase service-role key to the Worker or browser.
5. Configure a Cloudflare rate-limiting rule for both POST routes before production. No Durable Object rate limiter is bundled in this first connector.
6. Deploy to a new Worker name only after staging tests; do not overwrite existing ANVORA or Seed Intelligence Worker names.

## Authentication model

The Worker calls the new Supabase project's `/auth/v1/user` endpoint using the caller's access token and the publishable key, then compares the returned user ID with the configured authorized administrator ID. A valid authenticated account other than the authorized administrator is rejected.

The publishable key is not a service-role secret, but it is stored as a Worker secret here to keep deployment configuration centralized. The Copernicus client secret must never be sent to the browser.

## Required pre-production tests

- Missing bearer token -> 401.
- Expired/invalid Supabase token -> 401.
- Valid token for another user -> 403.
- Valid authorized admin token -> provider request accepted.
- Disallowed Origin -> 403.
- Oversized body -> 413.
- Invalid geometry, bbox, date range or aggregation interval -> 400.
- Copernicus timeout -> 504.
- Copernicus non-2xx response -> 502.
- Confirm masked Sentinel-2 pixels do not contribute artificial zeros to provider statistics.
- Confirm Sentinel-1 acquisition and relative-orbit attribution independently; current response explicitly labels orbit attribution unresolved.

## User intervention required

The account owner must enter the Copernicus credentials and Supabase publishable key, and confirm the final audit application's exact public origin. ChatGPT has not deployed this Worker and cannot read or set the account's Cloudflare secrets.
