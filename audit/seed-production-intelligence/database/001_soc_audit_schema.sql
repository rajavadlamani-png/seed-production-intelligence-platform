-- SOC Audit Workbench schema extension.
-- Apply only after review in the intended Supabase project.
-- This migration adds SOC-specific tables; it does not alter existing Single Drainage tables.
-- All access remains restricted by the existing single-administrator authorization function.

create table if not exists public.soc_audit_requests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.audit_projects(id) on delete restrict,
  field_id uuid not null references public.audit_fields(id) on delete restrict,
  boundary_id uuid not null references public.audit_boundaries(id) on delete restrict,
  sde_run_id uuid references public.audit_runs(id) on delete restrict,
  audit_mode text not null check (audit_mode in ('SOC', 'BOTH')),
  report_preference text check (report_preference is null or report_preference in ('COMBINED', 'SEPARATE')),
  status text not null default 'INTAKE_COMPLETE'
    check (status in (
      'INTAKE_COMPLETE', 'BASELINE_QUEUED', 'BASELINE_RUNNING', 'BASELINE_READY',
      'MODEL_QUEUED', 'MODEL_RUNNING', 'MODELLED_VALIDATION_ONLY',
      'BLOCKED', 'FAILED'
    )),
  source_dataset text not null default 'OpenLandMap-soildb',
  source_collection_id text not null default 'oc_iso.10694.1995.mg.cm3',
  source_item_id text,
  baseline_period_start date,
  baseline_period_end date,
  depth_cm integer not null default 30 check (depth_cm = 30),
  minimum_valid_coverage numeric(5,4) not null default 0.9500
    check (minimum_valid_coverage > 0 and minimum_valid_coverage <= 1),
  requested_by uuid not null default auth.uid(),
  requested_at timestamptz not null default now(),
  completed_at timestamptz,
  failure_reason text,
  intake_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists soc_audit_requests_field_requested_idx
  on public.soc_audit_requests(field_id, requested_at desc);
create index if not exists soc_audit_requests_boundary_idx
  on public.soc_audit_requests(boundary_id);

create table if not exists public.soc_baseline_results (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.soc_audit_requests(id) on delete restrict,
  dataset_collection_id text not null,
  dataset_item_id text not null,
  dataset_version text,
  dataset_period_start date,
  dataset_period_end date,
  mean_asset_key text not null,
  uncertainty_p16_asset_key text,
  uncertainty_p84_asset_key text,
  mean_asset_resolution_m integer not null check (mean_asset_resolution_m = 30),
  uncertainty_asset_resolution_m integer check (uncertainty_asset_resolution_m = 120),
  depth_top_cm integer not null default 0 check (depth_top_cm = 0),
  depth_bottom_cm integer not null default 30 check (depth_bottom_cm = 30),
  mean_soc_density_kg_m3 numeric,
  p16_soc_density_kg_m3 numeric,
  p84_soc_density_kg_m3 numeric,
  valid_coverage_fraction numeric(7,6) check (valid_coverage_fraction between 0 and 1),
  valid_pixel_count bigint check (valid_pixel_count is null or valid_pixel_count >= 0),
  field_area_m2 numeric,
  baseline_soc_stock_t_ha numeric,
  baseline_soc_stock_covered_area_t_c numeric,
  baseline_soc_stock_total_t_c numeric,
  whole_field_total_available boolean not null default false,
  area_weighting_method text not null default 'EQUAL_AREA_POLYGON_PIXEL_INTERSECTION',
  stock_conversion_method text not null default 'SOC_DENSITY_KG_M3_X_0_30_M_X_10_T_HA',
  uncertainty_interpretation text not null default '120M P16/P84 context only; not 30M per-pixel uncertainty',
  data_sha256 text check (data_sha256 is null or data_sha256 ~ '^[0-9a-f]{64}$'),
  processing_config_sha256 text check (processing_config_sha256 is null or processing_config_sha256 ~ '^[0-9a-f]{64}$'),
  result_status text not null default 'PROVISIONAL'
    check (result_status in ('PROVISIONAL', 'BLOCKED_LOW_COVERAGE', 'VALIDATION_ONLY', 'INDEPENDENTLY_VALIDATED')),
  quality_flags jsonb not null default '[]'::jsonb,
  limitations jsonb not null default '[]'::jsonb,
  source_metadata jsonb not null default '{}'::jsonb,
  processed_at timestamptz not null default now()
);

create index if not exists soc_baseline_results_request_idx
  on public.soc_baseline_results(request_id, processed_at desc);

create table if not exists public.soc_model_runs (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.soc_audit_requests(id) on delete restrict,
  baseline_result_id uuid references public.soc_baseline_results(id) on delete restrict,
  model_name text not null default 'RothC',
  model_version text,
  model_status text not null default 'NOT_VALIDATED'
    check (model_status in ('NOT_VALIDATED', 'INTERNAL_VALIDATION', 'INDEPENDENT_VALIDATION')),
  status text not null default 'QUEUED'
    check (status in ('QUEUED', 'RUNNING', 'COMPLETED', 'BLOCKED', 'FAILED')),
  assessment_year integer,
  simulation_start date,
  simulation_end date,
  depth_cm integer not null default 30 check (depth_cm = 30),
  baseline_soc_stock_t_ha numeric,
  modelled_soc_stock_t_ha numeric,
  modelled_soc_change_t_ha numeric,
  annualised_soc_change_t_ha_year numeric,
  co2e_equivalent_t_ha_year numeric,
  input_provenance jsonb not null default '{}'::jsonb,
  uncertainty_assessment jsonb not null default '{}'::jsonb,
  model_config_sha256 text check (model_config_sha256 is null or model_config_sha256 ~ '^[0-9a-f]{64}$'),
  limitations jsonb not null default '[]'::jsonb,
  result_status text not null default 'VALIDATION_ONLY'
    check (result_status in ('EXPERIMENTAL', 'VALIDATION_ONLY', 'INDEPENDENTLY_VALIDATED')),
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists soc_model_runs_request_idx
  on public.soc_model_runs(request_id, created_at desc);

create table if not exists public.soc_model_inputs (
  id uuid primary key default gen_random_uuid(),
  model_run_id uuid not null references public.soc_model_runs(id) on delete restrict,
  variable_name text not null,
  period_start date,
  period_end date,
  value_numeric numeric,
  value_json jsonb,
  unit text,
  source_name text not null,
  source_uri text,
  source_version text,
  data_sha256 text check (data_sha256 is null or data_sha256 ~ '^[0-9a-f]{64}$'),
  quality_status text not null default 'UNASSESSED'
    check (quality_status in ('UNASSESSED', 'AVAILABLE', 'FLAGGED', 'MISSING', 'REJECTED')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists soc_model_inputs_run_idx
  on public.soc_model_inputs(model_run_id, variable_name, period_start);

alter table public.soc_audit_requests enable row level security;
alter table public.soc_baseline_results enable row level security;
alter table public.soc_model_runs enable row level security;
alter table public.soc_model_inputs enable row level security;

drop policy if exists soc_audit_requests_admin_all on public.soc_audit_requests;
create policy soc_audit_requests_admin_all
  on public.soc_audit_requests for all to authenticated
  using ((select audit_private.is_authorized_admin()))
  with check ((select audit_private.is_authorized_admin()));

drop policy if exists soc_baseline_results_admin_all on public.soc_baseline_results;
create policy soc_baseline_results_admin_all
  on public.soc_baseline_results for all to authenticated
  using ((select audit_private.is_authorized_admin()))
  with check ((select audit_private.is_authorized_admin()));

drop policy if exists soc_model_runs_admin_all on public.soc_model_runs;
create policy soc_model_runs_admin_all
  on public.soc_model_runs for all to authenticated
  using ((select audit_private.is_authorized_admin()))
  with check ((select audit_private.is_authorized_admin()));

drop policy if exists soc_model_inputs_admin_all on public.soc_model_inputs;
create policy soc_model_inputs_admin_all
  on public.soc_model_inputs for all to authenticated
  using ((select audit_private.is_authorized_admin()))
  with check ((select audit_private.is_authorized_admin()));

-- Supabase Data API exposure is grant-controlled. RLS remains mandatory.
grant select, insert, update on public.soc_audit_requests to authenticated;
grant select, insert, update on public.soc_baseline_results to authenticated;
grant select, insert, update on public.soc_model_runs to authenticated;
grant select, insert, update on public.soc_model_inputs to authenticated;

comment on table public.soc_audit_requests is
  'SOC audit requests linked to the shared immutable KML field and boundary records. KML is the only user-provided field input.';
comment on table public.soc_baseline_results is
  'Provisional OpenLandMap-soildb 0-30 cm SOC-density baseline results. 30 m mean and 120 m uncertainty assets are recorded separately.';
comment on table public.soc_model_runs is
  'Annual SOC model runs, initially planned around RothC. Outputs remain validation-only until inputs and model are locally validated.';
comment on table public.soc_model_inputs is
  'System-sourced monthly climate, soil, cover and management-proxy inputs with explicit source and quality provenance.';


-- System-sourced CLMS NDVI observations for the KML-boundary vegetation trend.
-- This table stores vegetation evidence only; it is not an SOC stock-change result.
create table if not exists public.soc_vegetation_observations (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.soc_audit_requests(id) on delete restrict,
  source_name text not null default 'Copernicus Land Monitoring Service',
  collection_id text not null,
  product_version text not null default 'V3',
  nominal_resolution_m integer not null default 300 check (nominal_resolution_m = 300),
  interval_start timestamptz not null,
  interval_end timestamptz not null,
  ndvi_mean numeric,
  ndvi_median numeric,
  ndvi_p10 numeric,
  ndvi_p90 numeric,
  ndvi_standard_deviation numeric,
  valid_pixel_count integer not null default 0 check (valid_pixel_count >= 0),
  no_data_count integer check (no_data_count is null or no_data_count >= 0),
  spatial_support_status text not null default 'UNASSESSED'
    check (spatial_support_status in ('NO_VALID_PIXELS', 'LOW_PIXEL_SUPPORT', 'PIXEL_SUPPORT_RECORDED')),
  geometry_sha256 text not null check (geometry_sha256 ~ '^[0-9a-f]{64}$'),
  response_sha256 text not null check (response_sha256 ~ '^[0-9a-f]{64}$'),
  processing_version text not null,
  provider_statistics jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint soc_vegetation_observations_interval_valid check (interval_end > interval_start),
  constraint soc_vegetation_observations_unique_interval
    unique (request_id, collection_id, interval_start, interval_end, processing_version)
);

create index if not exists soc_vegetation_observations_request_interval_idx
  on public.soc_vegetation_observations(request_id, interval_start);

alter table public.soc_vegetation_observations enable row level security;

drop policy if exists soc_vegetation_observations_admin_select on public.soc_vegetation_observations;
create policy soc_vegetation_observations_admin_select
  on public.soc_vegetation_observations for select to authenticated
  using ((select audit_private.is_authorized_admin()));

drop policy if exists soc_vegetation_observations_admin_insert on public.soc_vegetation_observations;
create policy soc_vegetation_observations_admin_insert
  on public.soc_vegetation_observations for insert to authenticated
  with check ((select audit_private.is_authorized_admin()));

grant select on public.soc_vegetation_observations to authenticated;
grant insert on public.soc_vegetation_observations to authenticated;

comment on table public.soc_vegetation_observations is
  'Immutable-by-policy Copernicus CLMS NDVI V3 per-dekad field-polygon statistics. Vegetation evidence only; not SOC stock change.';
