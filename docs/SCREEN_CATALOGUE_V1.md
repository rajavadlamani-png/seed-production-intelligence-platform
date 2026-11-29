# SageHarvest — Screen Catalogue and Navigation v1.0

Status: target screen catalogue aligned to the existing beta navigation and the PRS v1.0. Existing screens are not assumed to be fully connected to live data.

## A. Management workspace

| ID | Screen | Primary user | Core content | Main actions | Acceptance condition |
|---|---|---|---|---|---|
| M01 | Company sign-in/workspace chooser | All | Company selection, email/password, recovery | Sign in, recover password, switch company | Active membership and selected tenant verified server-side |
| M02 | Overview | Production Manager, Territory Manager | Plan/actual, allocations, field coverage, inspection status, exceptions | Filter, drill down, export | Every metric traces to scoped records and states unit/date |
| M03 | Planning register | Production Manager | Season, crop, hybrid, plan version, approved area/productivity/volume | Create draft, submit, approve, supersede | Approval and revisions are audited; approved values immutable |
| M04 | Target allocation | Production Manager, Territory Manager | Territory targets, allocation, balance, over-allocation | Allocate, revise, release | Sum and variance reconciliation are explicit |
| M05 | Parent-seed planning | Territory Manager | Parent types, lot IDs, seed-rate assumptions, requirement | Calculate requirement, request seed | Only approved crop/hybrid rates can drive calculations |
| M06 | Parent-seed movement | Territory Manager, authorized operations | Planned/issued/dispatched/received quantities and lot identity | Issue, dispatch, acknowledge receipt | Every movement is attributable and quantity-balanced |
| M07 | Grower & field roster | Production Manager, Territory Manager | Grower, seasonal field, crop/hybrid, acreage, geography, assignments | Search, edit, assign, inspect history | Company and geography scope enforced |
| M08 | Bulk import wizard | Production Manager | File, mapping, preview, duplicate/error summary | Upload, map, validate, commit/reject | Original file retained; row-level errors and batch identity retained |
| M09 | Field detail | Managers, authorized field officer | Grower, field ID, season, crop/hybrid, area sources, parent seed, activity | Review, assign, open map | Declared, GPS and satellite area never conflated |
| M10 | Boundary map & versions | Manager, field officer | Polygon, GPS track, KML source, area, accuracy, version | Capture, upload, compare, supersede | Geometry validated; old boundary remains accessible |
| M11 | Inspection board | Managers | Six stages by field, submitted/draft/review/approved status | Filter, review, return, approve | Server-enforced stage sequence |
| M12 | Inspection review | Quality officer, manager | Form answers, photos, GPS, anomalies, flags | Approve, return, create corrective action | Review reason and reviewer identity are stored |
| M13 | Corrective-action register | Field officer, manager | Issue, severity, owner, due date, evidence, status | Assign, update, close, escalate | Closure requires evidence and authorized review |
| M14 | Harvest register | Production, field teams | Field, date, quantity, unit, harvest lot | Record, reconcile, submit | Harvest lot has unique identity and source field |
| M15 | Processing & transformation | Processing manager | Input lots, output lots, losses, quantities, equipment/run | Create run, record outputs, reconcile | Transformation inputs/outputs balance under configured rules |
| M16 | Quality management | Quality officer | Standard, test, parameter, result, unit, lab, certificate | Record, review, release/hold | Standard version and result provenance retained |
| M17 | Packing & final lots | Processing, supply chain | Packing run, bag/packet count, final lot, label/QR | Pack, generate identifier, reconcile | Final lot traces to processing and parent seed |
| M18 | Dispatch | Supply chain | Final lot, destination, quantity, DC/STN, date | Dispatch, acknowledge | Dispatch quantity cannot exceed releasable inventory |
| M19 | Traceability explorer | Managers, auditor | Parent-to-final forward/reverse genealogy | Trace forward/backward, export | Splits, merges and transformations represented explicitly |
| M20 | Reports | Managers, CXO | Target/actual, acreage, yield, quality, risks, progress | Filter, schedule, export | Reports are reproducible from scoped source records |
| M21 | Satellite field explorer | Agronomist, manager | Sentinel-1/2 timeline, indices, acquisition metadata, QA | Compare dates, inspect anomaly | Sensor, processing, coverage and uncertainty visible |
| M22 | Weather & risk | Agronomist, manager | Forecast/observed weather, risk rules, field stage | Review alert, assign visit | Forecast source/time is distinct from recommendation |
| M23 | Soil-moisture workbench | Agronomist/data scientist | Ground truth, VWC, SAR/optical features, coverage, model evaluation | Import, calibrate, evaluate, export | No field-area classifier without validated spatial fractions |
| M24 | Climate evidence | Auditor, sustainability manager | Claim, evidence links, source class, gaps | Review, export, request correction | Claims distinguish verified/reported/derived/missing |
| M25 | Administration | Company Admin | Users, roles, geography, masters, templates, standards | Invite, suspend, configure, publish | Changes are authorized and audited |

## B. Field-officer mobile workspace

Persistent bottom navigation: Today | Fields | Inspections | Ask Ram | More.

| ID | Screen | Main content | Main actions | Acceptance condition |
|---|---|---|---|---|
| F01 | Welcome/sign-in | Company identity and approved sign-in | Authenticate | Real authentication only; demo mode clearly separated |
| F02 | Today | Assigned visits, due stages, follow-ups, sync state | Open task, navigate | Only assigned records appear |
| F03 | Assigned fields | Grower, field number, season, hybrid, parent-lot context | Select field | No unscoped farmer directory |
| F04 | Field summary | Boundary, declared/measured area, inspection status | Capture boundary, inspect | Values retain provenance |
| F05 | GPS boundary capture | Start/stop walk, track, accuracy, polygon and area | Capture, review, submit | Poor GPS points flagged; no silent acceptance |
| F06 | KML boundary upload | Select KML, preview geometry, source/hash | Upload, validate | Original file and server-validated geometry linked |
| F07 | Six-stage navigator | First Inspection, Vegetative, Pre Flowering, Flowering, Pre Harvesting, Harvesting | Open current stage | Later stages read-only until previous stage condition is met |
| F08 | Stage inspection form | Stage-specific fields and conditional questions | Save draft, submit | Draft and submitted remain distinct |
| F09 | Evidence capture | Photo, note, GPS/time and attachment metadata | Capture, attach | Upload state and provenance visible |
| F10 | Activity/input log | Fertilizer/agrochemical, quantity, unit, purpose, date | Record activity | Product and application remain reported facts until verified |
| F11 | Corrective action | Issue, assigned owner, due date, resolution evidence | Update, submit | Closure permission enforced |
| F12 | Harvest entry | Harvest date, weight/unit, moisture, DC/STN, dispatch date | Submit harvest | Valid field-season and lot relationship |
| F13 | Ask Ram | Contextual prompts, language selector, typed/voice entry | Ask, navigate to task | No simulated AI answer; unavailable services disclosed |
| F14 | More | Satellite report, completed-season summary, help, sync, account | Open report, sign out | Read-only intelligence is source-labelled |
| F15 | Sync status | Pending, synced, failed, conflict items | Retry, resolve | No false success indication |

## C. Auditor and evidence review

| ID | Screen | Purpose |
|---|---|---|
| A01 | Evidence package list | Select company/project/season/claim scope |
| A02 | Claim detail | Show claim wording, classification and evidence completeness |
| A03 | Evidence graph | Navigate source file → extracted value → field/activity/observation → claim |
| A04 | Source viewer | Read original file, checksum, date, location and extraction metadata |
| A05 | Review history | Show reviewer, comment, correction, approval and timestamp |
| A06 | Export centre | Generate controlled evidence package and manifest |

## D. Cross-screen navigation rules

- Company and season context remain visible and filter all screens.
- A field link opens the same canonical field detail from roster, inspection, satellite and reports.
- A grower link opens the grower master, not a duplicate module-specific record.
- Every lot link opens a genealogy-aware lot detail.
- Every alert opens the underlying evidence and the relevant field/task.
- The field officer sees only assigned records and permitted actions.
- Auditor access is read-only unless a separately authorized review workflow grants an action.
- All exports include generation time, tenant, filters, source scope and limitations.
