# Review of supplied Cloudflare Workers

**Scope:** source-code review only. No Worker has been edited or deployed.

## ANVORA v4.5.6 Sentinel-1 Worker

Findings:
- Copernicus client credentials are server-side Worker secrets (good).
- No caller authentication is implemented.
- CORS defaults to `*` when `ALLOWED_ORIGINS` is unset; CORS is not authentication.
- The Worker accepts caller-supplied Statistical API evalscript and largely passes through the request after shallow validation.
- It does not enforce a maximum date range, coordinate ranges, geometry validity, acquisition mode, polarization, orbit direction or processing profile.
- OAuth token is fetched on every request; no bounded token cache.
- Fetch timeout is cleared when response headers arrive; response-body reading is outside the timeout window.
- Error handling returns 400 for all errors in the outer catch, including internal/provider failures.
- Request body has no explicit size cap.
- Health response exposes endpoint and credential-configured boolean; no secret is exposed, but this can be reduced.

## Seed Production Intelligence EO Worker v1.0.1

Findings:
- No caller authentication is implemented.
- CORS defaults to `*` when `ALLOWED_ORIGINS` is unset.
- Sentinel-1 route accepts caller-supplied evalscript and arbitrary data source objects.
- Sentinel-2 route hard-codes scene-level maxCloudCoverage=20, which is not a field-level cloud/clear-pixel measure and can discard otherwise useful field observations.
- Sentinel-2 SCL mask excludes classes 3, 8, 9, 10 and 11 but not 1 (saturated/defective), 2 (dark-area pixels, including shadow-like pixels), or 7 (unclassified).
- Masked pixels are returned as zero values with a separate dataMask output. Statistical API documentation says dataMask controls excluded pixels, but the deployed behaviour must be tested with known masked pixels and sample/no-data counts before relying on it.
- No NDWI or MNDWI output.
- Token fetched for every request.
- Timeout is cleared after response headers; reading response.text() is not covered.
- Body-size guard checks Content-Length and then reads the full body before checking actual text length; use a streaming byte limit.
- The route defaults aggregation to P10D if not supplied; the application must explicitly request and label its intended interval.
- S2 output currently returns P5D/other interval statistics, not guaranteed individual acquisition records.

## Shared required redesign

1. Authenticate each caller with the new Supabase project and authorize only the configured admin UID.
2. Require an explicit non-wildcard origin allowlist; reject disallowed preflight origins.
3. Own the evalscripts in the Worker; do not accept arbitrary caller code.
4. Validate geometry, bbox, time range, route, sensor, polarization and request size.
5. Keep the complete upstream timeout active through body consumption.
6. Cache Copernicus tokens per isolate with expiry safety margin; tolerate cache loss by re-authenticating.
7. Return stable error classes, request IDs, elapsed time and upstream status without exposing credential or raw secret details.
8. Add rate limiting at Cloudflare edge before production.
9. Explicitly label temporal composites as interval statistics, not product acquisition timestamps.
10. Verify Sentinel-1 relative-orbit/product attribution before attaching orbit metadata to an observation.

## Important Sentinel-1 limitation

The Copernicus Sentinel Hub Statistical API supports temporal aggregation and mosaicking. The API documentation does not document relativeOrbitNumber as a standard Sentinel-1 dataFilter property. The catalogue exposes relative-orbit metadata, but catalogue selection followed by a broad date-window statistics request does not prove that the returned statistics belong to that orbit. A tested acquisition/product isolation mechanism is required. Until then, orbit attribution is unresolved and those observations must not be used for orbit-specific claims.

## Deployment boundary

Do not replace the existing production Worker endpoints with the redesigned Worker until:
- the new Supabase Auth integration is configured;
- the exact allowed frontend origins are known;
- Cloudflare secrets are entered by the account owner;
- provider tests establish acquisition and pixel-mask semantics;
- the new Worker passes negative/positive authentication tests and rate-limit tests.
