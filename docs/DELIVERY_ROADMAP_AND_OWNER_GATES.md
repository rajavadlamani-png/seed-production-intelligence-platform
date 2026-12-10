# SageHarvest — Delivery Roadmap, Readiness and Owner Intervention Register

Status: working programme plan based on PRS v1.0 and repository/database inspection on 29 November 2026.

## 1. Delivery approach

Continue from the existing repository and connected Supabase project. Work in isolated branches and pull requests. Do not merge or deploy a feature simply because it is coded. Do not change production grants, RLS, migrations, secrets or data without a documented verification plan and explicit owner approval at the relevant gate.

The previously agreed initial beta operating scope is one company, two field users and one manager. Treat this as a controlled pilot, not evidence of multi-customer production readiness.

## 2. Workstreams and phases

| Phase | Workstream | Main outputs | Exit criteria |
|---|---|---|---|
| 0 | Baseline and architecture | Current-state inventory, screen catalogue, domain model, architecture, intervention register | Owner accepts scope and architecture baseline |
| 1 | Identity and authorization | Company workspace, membership, role/geography policies, audit | Two-company and multi-role positive/negative RLS tests pass |
| 2 | Core operational workflow | Plans, allocations, parent-seed movement, grower import, assignment | End-to-end plan-to-assigned-field flow reconciles |
| 3 | Field execution | Boundary capture, six inspections, evidence, corrective actions, offline sync | Field officer completes and submits a field workflow; manager reviews it |
| 4 | Production and traceability | Harvest, processing, quality, packing, final lot, dispatch | Forward/reverse genealogy and quantity reconciliation pass |
| 5 | Satellite and weather | Provider ingestion, field observations, freshness/coverage, map/timeline | Repeatable retrieval and field-level QA with no-data handling |
| 6 | Crop intelligence | Rules, anomaly triage, stage context, risk and yield models | Independent validation, segment metrics and human review |
| 7 | Climate evidence | Evidence graph, ANVORA export contract, audit package | Claims trace to original evidence and reviewer trail |
| 8 | Production hardening | Security, performance, backup/recovery, monitoring, privacy, support | Formal go-live checklist approved |

## 3. Current state and known open work

### Existing repository
- Current application is a static HTML/CSS/JavaScript product with a separate beta/ workspace.
- The management workspace already exposes planning, field roster, inspections, production/lots, reports, GPS boundary intelligence, Sentinel-1 backscatter, a Google + Sentinel-2 viewer, VM0051 audit register and soil-moisture workbench.
- The README identifies important demo/prototype boundaries. Preserve those disclosures.
- Existing docs include product requirements, database schema baseline, RLS authorization matrix, customer configurability and onboarding design. Some older documents have status statements that predate the live Supabase implementation and should be reconciled rather than copied forward as current facts.

### Connected Supabase project
- Project ref: xjtzvhtoeormizrhozoy.
- PostgreSQL 17.11 with project status ACTIVE_HEALTHY.
- 36 recorded migrations at inspection time.
- RLS enabled on listed public tables.
- Existing records include one company, five company memberships, 51 growers and 51 fields. Other Beta and environmental evidence tables also contain records.
- Do not infer that every table is connected to production UI or that all records are real customer records without checking source and environment.

### Open pull requests observed
- PR #77: live grower master and KML boundary upload; migrations already applied to the connected project. A real browser upload test remains required. Do not reimplement this work on another branch.
- PR #70: Sentinel-1 catalogue expanded-attribute correction; requires CI and live retrieval verification before merge.
- PR #64: NISAR pipeline; remains draft with provider/processor secrets and live authenticated validation outstanding.
- PR #83 and PR #82: standalone drainage audit workbench foundations; these are specialized audit workstreams and must remain isolated from the core seed-production product release unless explicitly prioritized.
- Other open PRs exist. Inspect their status and scope before making overlapping changes.

## 4. Immediate technical findings

### Security advisor
- Informational finding: public.nisar_processing_jobs has RLS enabled but no policies. Its table comment says it is private service-managed state and is accessed through authenticated Edge Functions using service role. Confirm its direct grants and function boundary; do not add a broad authenticated policy merely to silence the linter.
- Warning: Supabase leaked-password protection is disabled. This is an Auth configuration change that the project owner must approve and enable in the Supabase dashboard.
- Do not treat the advisor result as a full security certification.

### Performance advisor
- The advisor reported foreign keys without covering indexes and unused indexes. Review each finding against actual query plans and workload before adding or removing indexes. Do not bulk-delete unused indexes or apply blanket indexes without checking composite access patterns.

### Deployment and production readiness
- Current static hosting is suitable for a public demonstration, not real farmer data.
- Supabase Auth and schema presence do not by themselves prove complete workflow persistence.
- The live KML upload path needs a real approved sample file and browser test.
- External provider credentials, domain/origin restrictions and paid compute require owner action and cost approval.

## 5. Owner intervention register

The assistant can continue with documentation, code review, safe isolated branch changes, deterministic tests and non-destructive database inspection. The owner must intervene at the following points.

| Gate | Owner input/action required | Why it cannot be safely guessed | Work that can continue before intervention |
|---|---|---|---|
| O1 — Pilot identity | Confirm the exact pilot company and the two field users plus one manager; approve invitations/roles | Real identities and access grants are owner-controlled | Prepare test cases and role matrix |
| O2 — Operational source data | Supply/approve one representative grower/field Excel and one KML boundary with sensitive data minimized | Field keys, source semantics, geometry and units must be validated against real operating records | Build import validation contracts and synthetic tests |
| O3 — Crop rules | Approve Paddy and any additional crop inspection fields, conditional logic, stage completion rules and SOP content | Statutory and agronomic rules must not be invented | Preserve the six Paddy forms and mark unapproved rules as review-required |
| O4 — Planning assumptions | Provide approved seasonal targets, crop/hybrid productivity assumptions and parent-seed rates | Required for valid allocation, parent-seed calculations and yield forecast | Implement structures and show unconfigured values honestly |
| O5 — Quality and release rules | Approve crop/hybrid-specific quality standards, lab parameters, hold/release authorities and tolerances | Seed quality decisions are consequential | Build configurable standards and workflow states |
| O6 — Security approval | Enable leaked-password protection and approve security remediation after review | Account-level security configuration and production access are owner decisions | Continue read-only inspection and test design |
| O7 — External services | Provide/authorize provider accounts, API credentials and approved callback/origin URLs via secret manager | Credentials and service terms must not be guessed or placed in source control | Build provider adapters with mock/test contracts |
| O8 — Hosting and spend | Approve hosting, compute, storage, domain, monitoring and recurring budget | Paid infrastructure creates ongoing cost | Prepare architecture and cost comparison without provisioning |
| O9 — Data governance | Approve retention, privacy notices, access to personal data, backups and recovery objectives | Company/legal governance belongs to the owner | Prepare controls and checklist |
| O10 — Release authorization | Approve final user acceptance, security evidence and production release | Deployment to real users/data is a business risk decision | Run CI, code review and non-production tests |

## 6. Stop conditions

Stop and ask the owner before:
- Applying destructive or broad database changes.
- Changing production RLS, grants, Auth settings or Storage policies.
- Merging a PR that changes production data paths or security boundaries.
- Creating paid infrastructure, enabling paid services or increasing quotas.
- Uploading real farmer/personal data or a source file containing sensitive details.
- Activating an unvalidated agronomic rule or model output as an operational decision.
- Deploying a public endpoint or changing production provider secrets.
- Declaring compliance, audit acceptance or production readiness without independent evidence.

## 7. Assistant operating protocol

For each work package:
1. Inspect the current branch, related PRs, migrations and affected screens.
2. Identify overlap and preserve existing work.
3. Work on a dedicated branch.
4. Add or update deterministic tests and documentation.
5. Verify the exact behavior changed.
6. Open a pull request; do not merge automatically where security or production data paths are involved.
7. Report completed work, verification evidence, remaining limitations and the next owner intervention.
8. Ask only for the specific owner action required at that gate.

## 8. Initial next steps

1. Complete the platform architecture and screen catalogue baseline.
2. Reconcile stale documentation with the actual live database and application status.
3. Review the existing open PRs for overlap and acceptance gaps.
4. Complete safe browser-level validation planning for PR #77.
5. Run role/tenant security tests against an isolated schema-matched environment before production approval.
6. Start the core workflow acceptance path with synthetic records: plan → allocation → parent seed → grower import → field assignment → boundary → inspection → harvest → lot genealogy.


## 9. Expanded live ACL inventory — read-only inspection, 29 November 2026

A follow-up read-only SQL inspection checked PostgreSQL table privileges for all 60 base tables in the public schema. The privilege checks returned:
- 51 tables where the anon role has TRUNCATE privilege.
- 52 tables where the authenticated role has TRUNCATE privilege.
- 49 tables where anon has DELETE privilege.
- 3 tables where authenticated has DELETE privilege.

The sample included core operational tables such as companies, company_memberships, fields, growers and inspections. The RLS policies inspected for these tables generally target authenticated users and scope row operations by active company membership. However, PostgreSQL TRUNCATE is not governed by RLS. The ACL inventory therefore requires urgent least-privilege review even though the inspection did not demonstrate an anonymous row read or execute a destructive statement.

Important qualifications:
- has_table_privilege reports effective PostgreSQL privileges, including inherited grants; it does not by itself identify the grant source or prove that a specific HTTP/API path exposes the operation.
- The SQL inspection was read-only. No DELETE, TRUNCATE, grant, revoke, policy, migration or data mutation was executed.
- Do not attempt a live destructive test.
- Before remediation, identify the ACL source (including PUBLIC and default privileges), map required application operations, and reproduce the effective grants in a disposable schema-matched staging environment.
- The earlier project instruction withholding production security approval remains in force. Do not apply a blanket revoke to the live project without the owner's explicit approval and a tested replacement-grant plan.

This finding is a production-readiness blocker. The immediate owner intervention is approval to proceed with a schema-matched staging ACL remediation exercise and review of its test results. Production change approval remains a separate gate.


### Default-privilege root cause confirmed

A second read-only inspection of PostgreSQL default ACL metadata found that schema public has default table privileges for both anon and authenticated, recorded under postgres and supabase_admin. The default privilege set includes DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE and UPDATE. This means future tables can inherit broad client-role privileges unless the defaults are corrected. A dedicated remediation plan is now documented in docs/SECURITY_ACL_REMEDIATION_PLAN.md.

This is stronger evidence than the initial effective-privilege count alone. It still does not prove that a specific HTTP/API path exposes every operation. It does establish a broad least-privilege configuration defect that must be corrected and tested before production approval.
