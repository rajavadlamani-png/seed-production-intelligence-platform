# SageHarvest — AI and Crop Intelligence Design v1.0

Status: target design. It separates capabilities already represented in the repository from future models that require approved training data, field references or provider integration.

## 1. Operating principle

The intelligence layer combines satellite observations, weather, crop/hybrid, geography, season, field-management records and historical production. It must not turn a correlation or remote-sensing anomaly into an unsupported diagnosis or compliance assertion.

Use three distinct output classes:
1. Observation: what a source measured or reported.
2. Inference: what a deterministic rule or model estimates from those observations.
3. Action: what a human may consider doing, subject to authority and agronomic review.

Every output must show source, time, coverage, uncertainty and human disposition.

## 2. Engine catalogue

| Engine | Inputs | Outputs | Initial method | Readiness gate |
|---|---|---|---|---|
| Data ingestion & harmonization | Excel/CSV, forms, APIs | Canonical records, row errors, provenance | Header mapping, unit validation, deterministic rules; AI assistance only for suggestions | Approved templates and duplicate keys |
| Field geometry QA | GPS tracks, KML, field master | Valid polygon, area, geometry quality, variance | PostGIS validation and deterministic checks | Approved source boundary and user test |
| Satellite observation pipeline | Sentinel-1 SAR, Sentinel-2 optical, field polygons | Dated field statistics, coverage, QA flags | Provider retrieval + geospatial processing | Provider response, geometry and no-data validation |
| Crop-stage context | Crop, hybrid, season, sowing/inspection dates, optical series | Stage estimate and confidence | Rule baseline; supervised model later | Agronomist-approved labels and field observations |
| Weather risk | Forecast/observed weather, field location, crop stage | Weather hazards and timing context | Threshold/rule engine | Provider SLA, local validation and approved rules |
| Crop anomaly triage | NDVI/NDRE/NDMI where available, SAR series, weather, inspection | Anomaly flag, affected dates/area, confidence | Baseline statistical anomaly detection | Historical baseline and independent field review |
| Pest/disease risk | Weather, stage, observations, confirmed cases | Risk flag for inspection | Rule-based risk only initially | Crop-specific validated thresholds and confirmed case data |
| Yield prediction | Historical yield, crop/hybrid, geography, season, management, weather, satellite | Field/cluster/state yield distribution | MLR baseline, Random Forest, Gradient Boosting; ANN only if sample size justifies | Multi-season representative labels and leakage-safe validation |
| G×E analysis | Genotype/hybrid × environment × management | Suitability, stability and interaction effects | Mixed models / hierarchical analysis; ML comparison | Correct hybrid, site, season and management metadata |
| Recommendation prioritization | Risks, urgency, location, workload, weather | Next-best-action queue | Explainable rules and weighted ranking | Approved escalation matrix and user workflow |
| Conversational assistant | Authorized records, knowledge base, tool outputs | Answers, summaries, task navigation | Retrieval + permission-filtered tool calls | Security test, citations to records and language QA |
| Climate evidence assembler | Activities, input records, weather, satellite, harvest, evidence | Claim/evidence bundle with provenance | Deterministic evidence graph and completeness rules | Methodology-specific approved evidence requirements |

## 3. Satellite-first design

### Sentinel-2 optical
Potential features include NDVI, NDRE, NDMI and other indices only where source bands, cloud masking and resolution support the calculation. Store acquisition date, source product, processing version, valid-pixel coverage and quality flags.

### Sentinel-1 SAR
Store VV/VH backscatter, polarization, orbit direction/relative orbit when available, acquisition date, incidence-angle context, processing version and geometry coverage. Do not interpret a single backscatter shift as a confirmed crop event.

### Multi-sensor fusion
Join observations by field and time window with explicit date tolerance. Keep source observations separate from fused features. Do not interpolate missing acquisitions without recording the method. SAR/optical time series are context and anomaly signals; they are not direct measurements of yield, disease or field operations.

### Spatial coverage
Field-average statistics are not pixel-level maps. A field-average VWC estimate must not be used to infer the percentage of field area below a threshold. Area-fraction classification requires validated pixel/area retrieval and sufficient valid coverage.

## 4. Weather engine

Each observation must identify:
- Provider and product.
- Forecast versus observed/reanalysis status.
- Issue/creation time and valid time.
- Spatial coordinate/grid or field match method.
- Units, missing-value semantics and source resolution.
- Retrieval time and stale-data status.

The engine may produce risk context for rainfall, heat, dry spell, wind and disease-conducive weather only when rules are approved for the crop, hybrid, region and crop stage. The system must display the source forecast separately from the recommended action.

## 5. Yield prediction protocol

### Candidate models
- Baseline: historical mean and multiple linear regression.
- Tree models: Random Forest and Gradient Boosting.
- Neural network: ANN only after sample size and validation design justify it.

### Feature groups
- Genotype: hybrid, parent combination where relevant, seed class.
- Environment: district/cluster, soil/geography where available, weather, satellite time series.
- Management: sowing date, planting density or approved practice records, irrigation and input activity.
- Phenology: inspection stage dates and validated crop-stage observations.
- Historical context: prior yields and production outcomes with season and field identity.

### Validation
- Split by field/site and season, not random rows alone.
- Prevent the same field or near-duplicate field-season records from leaking across training and test sets.
- Use a chronological holdout where sufficient seasons exist.
- Report MAE, RMSE, bias, R² and MAPE where denominator and target definition make MAPE meaningful.
- Report segment metrics by crop, hybrid, geography and season.
- Compare with a simple baseline and retain the model only if it improves out-of-sample performance.
- Store prediction interval/uncertainty where calibrated; otherwise state that uncertainty is not calibrated.

Previously stated programme aspirations for MAPE were below 20%, below 15% and below 10% across successive programme years. These are targets, not achieved results. Validate feasibility against actual data quality, crop/region coverage and baseline performance before treating them as acceptance thresholds.

## 6. G×E intelligence

Use a structured trial/production dataset with:
- Genotype/hybrid identity and seed lot.
- Environment: location, season, soil and weather context.
- Management: planting date, spacing, inputs and irrigation where recorded.
- Replication/design metadata where available.
- Outcome definition, unit and measurement protocol.

Start with descriptive hybrid × geography × season summaries and mixed-effects analysis where the experimental design supports it. Only then compare machine-learning methods. Do not claim hybrid suitability from sparse observational records without confounding controls and validation.

## 7. Risk and next-best-action engine

Each risk item should contain:
- Risk category and code.
- Severity and urgency.
- Affected field/lot and valid period.
- Triggering evidence and rule/model version.
- Explanation in plain language.
- Confidence or evidence completeness.
- Recommended action, owner and due date.
- Human decision and closure evidence.

Green/Yellow/Red should represent workflow disposition, not a hidden model score. Every status needs a reason and threshold/configuration version. Missing evidence must not be treated as Green.

## 8. Conversational AI

Ask Ram should:
- Authenticate the user and derive tenant/role/geography from trusted session context.
- Retrieve only records the user is authorized to access.
- Cite record identifiers, dates and source fields in operational answers.
- Distinguish stored facts from estimates and general guidance.
- Refuse to fabricate weather, satellite, yield or inspection values.
- Offer navigation and task assistance before attempting high-impact recommendations.
- Keep voice and local-language claims limited to languages and speech services actually tested.

AI photo diagnosis is not in the current implementation scope. Do not add it, provision provider credentials or present photo previews as AI analysis without a later explicit product decision and a separate validation plan.

## 9. Model governance and monitoring

Every model release must have:
- Model name, version and owner.
- Training data snapshot, date range and inclusion/exclusion criteria.
- Feature definitions and units.
- Train/validation/test split strategy.
- Evaluation metrics and segment performance.
- Known limitations and out-of-distribution handling.
- Approval status and deployment date.
- Prediction input snapshot, output, uncertainty and model version.
- Human confirmation and subsequent actual outcome.

Monitor drift, missingness, calibration, performance by segment and prediction-to-outcome delay. Roll back or disable a model if performance degrades or the input contract changes.

## 10. Release sequence

1. Data quality, provenance and field identity.
2. Reliable Sentinel-1/2 and weather observations with source/quality metadata.
3. Descriptive analytics and deterministic alerts.
4. Crop-stage and anomaly models with agronomist-labelled reference data.
5. Yield baseline and comparative models with multi-season outcomes.
6. G×E analysis and hybrid suitability only after trial/production metadata is sufficient.
7. Conversational AI grounded in authorized live records.
8. Automated climate evidence assembly with methodology-specific review.

No model should be described as validated solely because the code runs or synthetic tests pass.
