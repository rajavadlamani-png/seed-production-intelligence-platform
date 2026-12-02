# Seed Production Intelligence Platform
## Screen Sitemap and Navigation — Draft 0.1

**Repository boundary:** All work for this product must remain under `/audit/seed-production-intelligence/`. The existing Single Drainage Audit files directly under `/audit/` are out of scope and must not be modified.

**Source basis:** Product Requirements Specification v1.0 supplied for this project. This document organizes the requirements into a proposed user interface; it does not claim that the screens or functions are already implemented.

## 1. Product interface model

One platform, one identity and authorization model, one shared data model, with two role-oriented interfaces:

- **Desktop web:** planning, oversight, analysis, approvals, administration and reporting.
- **Mobile web/app experience:** field execution, GPS capture, inspections, photographs, voice notes and offline synchronization.

Mobile is not a second system and is not required for every user. A field officer may work mainly on mobile; a corporate or supply-chain manager may work mainly on desktop. Authorized users may use either interface where the workflow makes sense.

## 2. Desktop navigation and screen inventory

### A. Home and executive oversight
1. **Executive Dashboard** — production plan, acreage, forecast, risk distribution, inspection completion, quality and traceability status.
2. **My Work Queue** — approvals, exceptions, overdue inspections and assigned actions.
3. **Enterprise Alerts** — RED/YELLOW/GREEN alerts with cause, evidence, owner and due date.
4. **Performance and KPI Explorer** — target-versus-actual views by crop, hybrid, geography and season.

### B. Production planning
5. **Season Setup** — season calendar, crop and geography scope.
6. **Production Plan** — crop/hybrid targets, planned acreage and production targets.
7. **Hybrid and Geography Allocation** — G×E-oriented allocation and suitability review.
8. **Parent Seed Plan** — parent seed availability, allocation and genealogy references.
9. **Plan Scenario Simulator** — compare acreage, yield, weather and loss assumptions. Advanced simulation is a later-phase capability.

### C. Grower and field master data
10. **Grower Register** — grower profile, agreements, contacts and production history.
11. **Grower Detail** — linked fields, seasons, agreements, inspections and harvest history.
12. **Field Register** — searchable field list with crop, hybrid, season, area and status.
13. **Field Digital Twin** — map, polygon, declared/GPS/satellite area, crop history, activities, observations, risk and evidence.
14. **Field Map and Geography Explorer** — fields by village, cluster, district and state.
15. **Bulk Data Import** — Excel/CSV upload, source-file retention and batch tracking.
16. **Import Mapping and Validation** — column mapping, unit checks, duplicate detection, ambiguity resolution and import preview.

### D. Field production operations
17. **Production Overview** — operational progress by crop, hybrid, geography and season.
18. **Inspection Register** — six lifecycle inspection stages and completion status.
19. **Inspection Detail and Review** — checklist, observations, photographs, GPS, AI findings and approval.
20. **Farm Activity Register** — fertilizer, crop protection, irrigation, roguing and other interventions.
21. **Activity Evidence Review** — invoices, photographs, location, date, product and quantity.
22. **Corrective Action Tracker** — assigned actions, due dates, status and closure evidence.
23. **Field Visit Planner** — priority fields and visit assignments.
24. **Route and Visit Review** — planned visits and completion evidence.

### E. Satellite, weather and AI intelligence
25. **Satellite Intelligence Dashboard** — field-level imagery availability, vegetation indices and anomaly summaries.
26. **Field Satellite Time Series** — NDVI/NDRE trajectories and historical comparisons.
27. **Satellite Anomaly Explorer** — spatial anomalies requiring review; not treated as confirmed agronomic diagnoses.
28. **Weather Dashboard** — forecast and historical weather by geography/field.
29. **Weather Risk Explorer** — weather-linked operational risk windows.
30. **AI Crop Intelligence** — crop health, stage estimates, stress and production-risk outputs.
31. **Pest and Disease Review** — image-based suggestions, confidence, severity and human confirmation.
32. **Yield and Production Forecast** — forecast by field, hybrid, geography and season, with drivers and uncertainty.
33. **Next Best Action Centre** — recommended inspections and interventions, with rationale and responsible person.
34. **AI Prediction Audit** — model/version, inputs, confidence, human review and observed outcome.

### F. Harvest, processing and quality
35. **Harvest Planning and Progress** — expected harvest windows and actual completion.
36. **Harvest Lot Register** — field-to-harvest-lot linkage and quantities.
37. **Processing Lot Register** — processing batches and source harvest lots.
38. **Quality Test Register** — configurable quality parameters, results, standards and evidence.
39. **Quality Review and Disposition** — approve, hold or reject based on authorized quality rules.
40. **Packing and Final Seed Lot Register** — final lot creation and parent genealogy.
41. **Traceability Explorer** — forward and backward trace from parent seed to final seed lot.

### G. Climate, evidence and reporting
42. **Evidence Graph Explorer** — claims linked to source records, files, locations and provenance.
43. **Climate Ledger Workspace** — field activities and evidence prepared for ANVORA workflows.
44. **Evidence Completeness Review** — verified, derived, satellite, reported and missing classifications.
45. **MIS Report Builder** — geography, crop, hybrid, season and operational filters.
46. **Standard Reports and Exports** — production, acreage, inspection, risk, quality and traceability.

### H. Administration and governance
47. **Company and Tenant Setup** — company-level configuration and isolation.
48. **User and Role Administration** — users, invitations, role assignments and approvals.
49. **Geographic Access Control** — state/district/cluster/field-level authorization.
50. **Crop, Hybrid and Season Masters** — configurable reference data.
51. **Inspection Template Administration** — stage checklists and mandatory fields.
52. **Quality Standard Administration** — crop/company-specific quality parameters.
53. **Integration Configuration** — approved ERP, weather, satellite, GIS and laboratory connections.
54. **Audit Log and Data Provenance** — source, actor, timestamp and change history.
55. **AI Governance and Model Registry** — model versions, approval status and performance monitoring.
56. **Security, Privacy and Retention** — access policies, data handling and retention controls.

## 3. Mobile navigation and screen inventory

Recommended primary navigation: **Home · Fields · Inspections · Actions · Profile**. The mobile experience should prioritize fast field work rather than reproduce every desktop menu.

1. **Mobile Sign-in and Device Session** — secure sign-in and session handling.
2. **Field Home** — assigned work, today's visits, urgent alerts and pending synchronization.
3. **My Fields** — assigned fields with search, map and status.
4. **Field Detail** — grower, crop, hybrid, season, parent seed and recent field history.
5. **Field Navigation** — open field location and directions using an available mapping service.
6. **GPS Boundary Measurement** — start/stop boundary walk, capture GPS track, accuracy and measured polygon.
7. **Area Comparison** — declared versus GPS versus available satellite-derived area, with variance flags.
8. **Inspection Task List** — assigned inspections by stage and due date.
9. **Inspection Capture** — dynamic checklist, observations, photographs, GPS and submission.
10. **Photo and Voice Evidence Capture** — attach images and voice notes to the correct field/activity.
11. **Farm Activity Capture** — record intervention, product, quantity, date and supporting evidence.
12. **Pest/Disease Observation** — image capture and AI suggestion for human review.
13. **Corrective Action Capture** — view assigned action, record work completed and attach closure evidence.
14. **Visit Completion** — record visit outcome, follow-up and location evidence.
15. **Offline Work Queue** — show locally saved records awaiting synchronization.
16. **Synchronization Status** — pending, synced and failed items with retry and conflict handling.
17. **Notifications and Alerts** — field-specific alerts and assigned actions.
18. **Profile and Work Settings** — user details, assigned geography, language and app settings.

## 4. Role-to-interface guidance

| Role | Primary interface | Typical work |
|---|---|---|
| Field Officer | Mobile | Field visits, GPS, inspections, photos, activities |
| Agronomist | Mobile + Desktop | Diagnose, review observations, advise and validate |
| District Manager | Desktop + Mobile | District oversight, exceptions, approvals and field visits |
| State Head | Desktop | State performance, production risks and escalations |
| Seed Production Manager | Desktop | Planning, allocation, production progress and forecasts |
| Quality Officer | Desktop + Mobile | Sampling, test results, quality review and holds |
| Processing Manager | Desktop | Harvest intake, processing lots and reconciliation |
| Supply Chain Manager | Desktop | Availability, inventory visibility, traceability and supply risk |
| Auditor | Desktop; mobile evidence review where useful | Evidence review and traceability |
| CXO / Management | Desktop | Enterprise dashboard, scenarios and decisions |
| Company Admin | Desktop | Tenant configuration, users, masters and permissions |

## 5. Mobile scope decision

Mobile is justified by workflows that need to happen at the field: GPS boundary capture, geotagged inspections, camera evidence, voice notes and offline work. It is not justified merely to provide a smaller copy of the desktop dashboard.

For the first release, prioritize:
- Assigned fields and field details
- GPS boundary capture
- Inspection capture for the configured lifecycle stages
- Photograph and voice-note evidence
- Farm activity capture
- Offline save and synchronization
- Corrective action closure

Do not make route optimization, advanced computer vision, full offline map downloads or all desktop administration screens prerequisites for the first mobile release.

## 6. Delivery sequence

**Release 1 — Operational foundation**
- Desktop: sign-in, role/geography access, grower/field register, bulk import, field digital twin, inspection register, basic dashboards.
- Mobile: assigned fields, field detail, GPS capture, inspection capture, photo evidence and offline queue.

**Release 2 — Intelligence**
- Satellite time series, weather integration, anomaly review, AI-assisted observations, risk and next-best-action workflows.

**Release 3 — Seed chain and assurance**
- Harvest, processing, quality, final seed lots, genealogy, evidence graph and ANVORA data exchange.

**Release 4 — Optimization**
- G×E analytics, yield forecasting maturity, route optimization, scenario simulation and model feedback.

## 7. Important implementation boundaries

- This is a proposed sitemap derived from the PRS, not a claim that all screens are approved or technically available.
- Screen access must be permission-driven; users should see only authorized company and geography data.
- AI findings and satellite anomalies are decision support, not verified facts until validated under the relevant workflow.
- Offline synchronization must define conflict resolution, duplicate prevention and evidence upload retry behavior before production deployment.
- No screen in this product should be added by changing the existing Single Drainage Audit application.
