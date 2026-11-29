# Live Supabase ACL Remediation Plan — Seed Production Intelligence

Status: investigation and remediation plan only. No database mutation has been performed.

Project: seed-production-intelligence (ref xjtzvhtoeormizrhozoy)
Inspection date: 29 November 2026
Database: PostgreSQL 17.11

## 1. Finding

A read-only privilege inventory across 60 base tables in schema public reported:
- anon has effective TRUNCATE privilege on 51 tables.
- authenticated has effective TRUNCATE privilege on 52 tables.
- anon has effective DELETE privilege on 49 tables.
- authenticated has effective DELETE privilege on 3 tables.

Core tables in the sample included companies, company_memberships, fields, growers and inspections.

A separate read-only inspection of pg_default_acl showed default table privileges for schema public granted to anon and authenticated by both postgres and supabase_admin. The listed default privileges included DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE and UPDATE.

This indicates that the problem is not limited to a few table-specific grants: broad default privileges can also propagate to subsequently created public tables.

## 2. Security interpretation

- RLS controls row visibility and row-level INSERT/UPDATE/DELETE policy evaluation.
- PostgreSQL TRUNCATE is a table-level operation and is not filtered by RLS.
- Effective table privileges do not alone prove that a particular HTTP route exposes an operation; the reachable API surface, database role and function grants also matter.
- Nevertheless, broad TRUNCATE and DELETE privileges for client roles are not an acceptable least-privilege baseline for a multi-tenant operational database.
- The read-only inventory did not attempt to read another tenant's rows, delete rows or truncate any table. No exploitability test was run.

## 3. Immediate containment and approval

Do not run destructive tests against the connected project. Do not apply a blanket REVOKE directly to the live database.

The project owner previously withheld production security approval and requested a schema-matched staging validation. That restriction remains active.

Required owner approval:
1. Authorize creation of a disposable schema-matched staging environment.
2. Authorize use of a schema-only export of project xjtzvhtoeormizrhozoy for that staging exercise.
3. Confirm that no production data, personal information, credentials or secrets are included in the export.
4. Review the staging test report before any production change is proposed.

## 4. Remediation design

### A. Inventory and source attribution
- Capture table ACLs, schema ACLs, default ACLs, function EXECUTE grants, RLS enablement/force flags and policies.
- Identify whether broad privileges originate from PUBLIC, anon, authenticated, postgres or supabase_admin.
- Inventory SECURITY DEFINER functions, triggers and exposed RPC endpoints.
- Record current Data API exposed schemas and grants separately from RLS policies.

### B. Default privilege correction
- Replace broad future-table defaults for client roles with least-privilege defaults.
- Ensure anon receives no table privileges in the application schema.
- Grant authenticated only the table operations required by the client contract.
- Keep service-role and owner privileges separate from client-role defaults.
- Account for both postgres and supabase_admin as default-privilege grantors where applicable.
- Verify that newly created test tables do not inherit DELETE, TRUNCATE, REFERENCES, TRIGGER or MAINTAIN for client roles.

### C. Existing table correction
- Remove client-role TRUNCATE from all tenant-owned tables.
- Remove direct DELETE from ordinary client roles unless a documented business workflow explicitly requires it.
- Remove unused REFERENCES, TRIGGER and MAINTAIN privileges from client roles.
- Preserve required SELECT/INSERT/UPDATE only where the corresponding RLS policies and application behavior require them.
- Keep sensitive audit, membership and service-managed tables restricted to trusted server-side paths.
- Do not use a blanket grant or revoke without table-by-table operation mapping.

### D. RLS and workflow validation
Use two synthetic companies, at least two geographic scopes, and synthetic users for:
- anonymous role;
- company admin;
- manager;
- territory manager;
- field officer;
- read-only user;
- service role.

For every exposed table, test allowed and denied SELECT/INSERT/UPDATE/DELETE. Explicitly test that client roles cannot TRUNCATE. Test known UUID access across companies and across geographic assignments. Verify workflow RPCs and Edge Functions separately.

### E. Regression and deployment
- Run migration tests on a disposable PostgreSQL/Supabase stack.
- Run Supabase Auth and PostgREST role-context tests, not only a hand-built auth.uid() shim.
- Run storage policy tests for private evidence buckets.
- Run the repository CI workflows.
- Review Supabase security advisors after remediation.
- Prepare a rollback plan and an exact grant diff.
- Only after owner approval, schedule a controlled production migration and re-run the same read-only privilege inventory.

## 5. Acceptance criteria

The remediation is not complete until:
1. anon has no table privileges on tenant-owned application tables.
2. authenticated has no TRUNCATE privilege on tenant-owned application tables.
3. authenticated direct DELETE is absent unless a documented table-specific workflow requires it.
4. default privileges for future public tables are least-privilege.
5. all legitimate application operations continue to work under RLS.
6. cross-company and cross-geography access tests pass.
7. no client role can alter audit history or membership administration outside approved server-side operations.
8. the post-change privilege inventory and advisor results are retained as release evidence.

## 6. Separate Auth configuration warning

The Supabase security advisor also reports leaked-password protection disabled. The project owner should enable this Auth setting after reviewing its operational effect. This is a dashboard-level Auth setting and is not changed by the SQL ACL remediation.

## 7. Current state

- Investigation: completed read-only.
- Root-cause evidence: broad default ACLs for public tables confirmed.
- Remediation SQL: not yet generated or applied.
- Staging schema export: owner action required.
- Staging role tests: pending.
- Production approval: not granted.
