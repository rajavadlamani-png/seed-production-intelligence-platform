# Live Supabase ACL Remediation Plan — Seed Production Intelligence

Status: investigation and remediation plan only. No database mutation has been performed.

Project: seed-production-intelligence (ref xjtzvhtoeormizrhozoy)  
Inspection date: 29 November 2026  
Database: PostgreSQL 17.11

## 1. Executive finding

The connected project has broad client-role table privileges in the `public` schema. This is a confirmed least-privilege misconfiguration at the PostgreSQL ACL layer. It is not, by itself, proof that an unauthenticated person can execute arbitrary SQL or that every granted operation is exposed through PostgREST.

Read-only inspection confirmed:
- 60 base tables exist in `public`; RLS is enabled on all 60.
- All 60 tables have explicit table ACLs in `pg_class.relacl`; this is not merely an artefact of PostgreSQL's default ACL display.
- `anon` has direct `TRUNCATE` on 51 tables and direct `DELETE` on 49.
- `authenticated` has direct `TRUNCATE` on 52 tables and direct `DELETE` on 3.
- The three tables with direct `authenticated DELETE` are `beta_production_plans`, `s1_backscatter_annotations` and `s1_backscatter_observations`.
- `anon` and `authenticated` have `USAGE` on the `public` schema.
- No RLS policies were found assigned to `anon` or `PUBLIC`; the inspected operational policies are scoped to `authenticated`.
- The security advisor reports one RLS-enabled table with no policies: `public.nisar_processing_jobs`.
- The security advisor also reports leaked-password protection disabled.

## 2. Existing table ACL detail

The direct ACL inventory was derived by expanding each table's `pg_class.relacl`, not by relying only on `has_table_privilege`.

| Role | SELECT | INSERT | UPDATE | DELETE | TRUNCATE | REFERENCES | TRIGGER | MAINTAIN |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| anon | 52 | 49 | 49 | 49 | 51 | 51 | 51 | 52 |
| authenticated | 59 | 54 | 51 | 3 | 52 | 52 | 52 | 53 |

The direct table grants are recorded as granted by `postgres`. The role `service_role` also has broad server-side privileges, which is expected for trusted server operations and must not be confused with client-role grants.

### Interpretation and reachability caveat

- RLS evaluates row-level access for operations such as SELECT, INSERT, UPDATE and DELETE.
- PostgreSQL `TRUNCATE` is not governed by RLS. A direct `TRUNCATE` ACL is therefore a serious least-privilege concern.
- PostgREST's normal table API is not itself a general SQL execution interface; this audit did not demonstrate that a client can invoke SQL `TRUNCATE` through an exposed HTTP route.
- No cross-tenant row read, write, DELETE or TRUNCATE attempt was made. No exploitability test was run.
- The broad grants should be removed or narrowed after staging validation, but the exact impact must be tested against the app's real REST/RPC/Edge Function paths.

## 3. Default privileges — future tables

A separate read-only inspection of `pg_default_acl` confirmed broad default table privileges in schema `public` for both creator roles `postgres` and `supabase_admin`.

The defaults include client-role `DELETE`, `INSERT`, `MAINTAIN`, `REFERENCES`, `SELECT`, `TRIGGER`, `TRUNCATE` and `UPDATE` grants. This means new public tables created under those roles can inherit broad client privileges unless the defaults are corrected.

Important distinction:
- Existing-table excess is present as explicit ACLs on all 60 current public tables.
- Default ACL excess is a separate forward-looking issue affecting future tables.
- Fixing only one layer will leave the other layer unresolved.

## 4. RLS policy inventory and exceptions

All 60 public base tables currently have RLS enabled. The advisor's no-policy finding is specifically `public.nisar_processing_jobs`.

### NISAR processing jobs — no client policy appears intentional

The table has no direct privileges for `anon` or `authenticated`; its table ACL is limited to the owner and `service_role`. The active `nisar-harmony-orchestrator` Edge Function has JWT verification enabled. Its code:
1. validates the caller with Supabase Auth `getUser()`;
2. verifies active company membership for the selected field;
3. uses a server-side service-role client to access `nisar_processing_jobs`.

On that evidence, this appears to be a service-managed table rather than a client-accessible table. Do not add a permissive RLS policy merely to silence the advisor. Keep the table private to the server-side workflow, and add an explicit comment/exception record or a narrower approved server access design. Confirm this architecture in staging before release.

## 5. Edge Function security spot-check

The active `vwc-daily-capture` function has `verify_jwt=false`, but its handler requires the `x-vwc-cron-token` header and calls `verify_vwc_cron_token` before creating a service-role client.

The database wrapper function uses an empty search path and delegates to `vwc_internal.verify_vwc_cron_token`. The internal function is SECURITY DEFINER, also uses an empty search path, and compares the supplied token to the Vault secret named `vwc_daily_capture_token`. The Vault query confirmed the secret name exists; the secret value was not retrieved.

This is a deliberate token-authenticated scheduled endpoint, not a JWT-authenticated user endpoint. Retain the token check, keep the secret value out of source/logs, and test invalid/missing token rejection and rotation in staging. The public wrapper returns only a boolean and should not expose the secret.

The NISAR function's `verify_jwt=true` and active-company check were also reviewed. This is a positive control for the service-managed NISAR table.

## 6. Immediate containment and approval

Do not run destructive tests against the connected project. Do not apply a blanket REVOKE directly to the live database.

The project owner requested schema-matched staging validation. That restriction remains active.

Required owner approval before staging:
1. Authorize creation of a disposable schema-matched staging environment.
2. Authorize use of a schema-only export of project `xjtzvhtoeormizrhozoy` for that staging exercise.
3. Confirm that no production data, personal information, credentials or secrets are included in the export.
4. Approve any staging cost if the Supabase branch/project workflow quotes a charge.
5. Review the staging test report before any production change is proposed.

## 7. Remediation design

### A. Inventory and source attribution
- Capture table ACLs, schema ACLs, default ACLs, function EXECUTE grants, RLS enablement/force flags and policies.
- Identify whether broad privileges originate from PUBLIC, anon, authenticated, postgres or supabase_admin.
- Inventory SECURITY DEFINER functions, triggers and exposed RPC endpoints.
- Record Data API exposed schemas and grants separately from RLS policies.
- Preserve the service-role access required by Edge Functions, but do not grant service-role capabilities to client roles.

### B. Default privilege correction
- Replace broad future-table defaults for client roles with least-privilege defaults.
- Ensure anon receives no table privileges in the application schema.
- Grant authenticated only the table operations required by the client contract.
- Keep service-role and owner privileges separate from client-role defaults.
- Account for both postgres and supabase_admin as default-privilege grantors where applicable.
- Verify that newly created test tables do not inherit DELETE, TRUNCATE, REFERENCES, TRIGGER or MAINTAIN for client roles.

### C. Existing table correction
- Remove client-role TRUNCATE from all tenant-owned tables.
- Remove direct DELETE from anon and from authenticated unless a documented business workflow explicitly requires it.
- Remove unused REFERENCES, TRIGGER and MAINTAIN privileges from client roles.
- Preserve required SELECT/INSERT/UPDATE only where the corresponding RLS policies and application behavior require them.
- Keep sensitive audit, membership and service-managed tables restricted to trusted server-side paths.
- Do not use a blanket grant or revoke without table-by-table operation mapping.
- Validate all 60 existing table ACLs and the schema ACL after changes.

### D. RLS and workflow validation
Use two synthetic companies, at least two geographic scopes, and synthetic users for:
- anonymous role;
- company admin;
- manager;
- territory manager;
- field officer;
- read-only user;
- service role.

For every exposed table, test allowed and denied SELECT/INSERT/UPDATE/DELETE. Explicitly test that client roles cannot TRUNCATE using a controlled SQL session in the disposable environment. Test known UUID access across companies and across geographic assignments. Verify workflow RPCs and Edge Functions separately.

### E. Regression and deployment
- Run migration tests on a disposable PostgreSQL/Supabase stack.
- Run Supabase Auth and PostgREST role-context tests, not only a hand-built `auth.uid()` shim.
- Run storage policy tests for private evidence buckets.
- Run the repository CI workflows.
- Review Supabase security advisors after remediation.
- Prepare a rollback plan and an exact grant diff.
- Only after owner approval, schedule a controlled production migration and re-run the same read-only privilege inventory.

## 8. Acceptance criteria

The remediation is not complete until:
1. anon has no table privileges on tenant-owned application tables.
2. authenticated has no TRUNCATE privilege on tenant-owned application tables.
3. authenticated direct DELETE is absent unless a documented table-specific workflow requires it.
4. default privileges for future public tables are least-privilege for both postgres and supabase_admin creators.
5. all legitimate application operations continue to work under RLS.
6. cross-company and cross-geography access tests pass.
7. no client role can alter audit history or membership administration outside approved server-side operations.
8. the NISAR processing table remains server-only and the Edge Function's user/company checks pass.
9. the VWC cron endpoint rejects missing/invalid tokens and passes token-rotation tests.
10. the post-change privilege inventory and advisor results are retained as release evidence.

## 9. Separate Auth configuration warning

The Supabase security advisor reports leaked-password protection disabled. The project owner should enable this Auth setting after reviewing its operational effect. This is a dashboard-level Auth setting and is not changed by SQL ACL remediation.

## 10. Current state

- Investigation: read-only second pass completed.
- Existing-table root cause: direct ACL grants on all 60 public base tables confirmed.
- Future-table root cause: broad default ACLs confirmed for postgres and supabase_admin.
- RLS baseline: enabled on all 60 public base tables; 59 have policies, one service-managed table has none.
- NISAR no-policy advisor: reviewed; likely intentional service-only design, not a reason to add a client policy.
- VWC unauthenticated-JWT endpoint: token-gated design reviewed; staging validation still required.
- Remediation SQL: not yet generated or applied.
- Staging environment: not created.
- Staging role tests: pending.
- Production approval: not granted.
