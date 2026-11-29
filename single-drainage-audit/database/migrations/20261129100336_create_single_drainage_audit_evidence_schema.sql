
create table public.audit_fields (
  id uuid primary key default gen_random_uuid(),
  field_code text not null unique,
  crop text not null default 'Paddy',
  village text, district text, state text,
  country text not null default 'India',
  location_source text,
  location_verified_status text not null default 'UNABLE_TO_VERIFY'
    check (location_verified_status in ('MATCH','DISTRICT_MISMATCH','STATE_MISMATCH','UNABLE_TO_VERIFY')),
  is_synthetic boolean not null default false,
  notes text,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.audit_boundaries (
  id uuid primary key default gen_random_uuid(),
  field_id uuid not null references public.audit_fields(id),
  version_no integer not null check (version_no > 0),
  original_filename text not null,
  storage_path text not null,
  source_sha256 text not null check (source_sha256 ~ '^[0-9a-f]{64}$'),
  geometry_geojson jsonb not null check (geometry_geojson->>'type' in ('Polygon','MultiPolygon')),
  geometry_bbox double precision[] not null,
  area_m2 double precision check (area_m2 > 0),
  vertex_count integer check (vertex_count > 0),
  geometry_validation jsonb not null default '{}'::jsonb,
  uploaded_by uuid not null default auth.uid(),
  uploaded_at timestamptz not null default now(),
  supersedes_boundary_id uuid references public.audit_boundaries(id),
  unique(field_id, version_no),
  unique(field_id, source_sha256)
);

create table public.audit_methodology_refs (
  id uuid primary key default gen_random_uuid(),
  methodology_id text not null,
  methodology_version text not null,
  program_name text not null default 'Verra VCS',
  program_version text,
  source_url text,
  source_document_sha256 text,
  status text not null default 'REFERENCE_ONLY'
    check (status in ('REFERENCE_ONLY','PROJECT_APPLICABLE','SUPERSEDED','RETIRED')),
  applicability_note text,
  recorded_by uuid not null default auth.uid(),
  recorded_at timestamptz not null default now(),
  unique(methodology_id, methodology_version, program_name, program_version)
);

create table public.audit_configs (
  id uuid primary key default gen_random_uuid(),
  config_name text not null,
  config_version text not null,
  config_json jsonb not null,
  config_sha256 text not null check (config_sha256 ~ '^[0-9a-f]{64}$'),
  frozen_at timestamptz not null default now(),
  frozen_by uuid not null default auth.uid(),
  rationale text not null,
  status text not null default 'PROPOSED'
    check (status in ('PROPOSED','VALIDATION_ONLY','APPROVED_FOR_SCREENING','RETIRED')),
  unique(config_name, config_version),
  unique(config_sha256)
);

create table public.audit_runs (
  id uuid primary key default gen_random_uuid(),
  field_id uuid not null references public.audit_fields(id),
  boundary_id uuid not null references public.audit_boundaries(id),
  config_id uuid not null references public.audit_configs(id),
  methodology_ref_id uuid references public.audit_methodology_refs(id),
  monitoring_start date not null,
  monitoring_end date not null,
  status text not null default 'queued'
    check (status in ('queued','running','completed','failed','cancelled')),
  app_version text not null,
  worker_versions jsonb not null default '{}'::jsonb,
  program_applicability jsonb not null default '{}'::jsonb,
  requested_by uuid not null default auth.uid(),
  requested_at timestamptz not null default now(),
  completed_at timestamptz,
  finding text check (finding in ('Not supported','Possible','Probable','Satellite-consistent')),
  summary jsonb not null default '{}'::jsonb,
  data_sha256 text check (data_sha256 is null or data_sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  check (monitoring_end >= monitoring_start)
);

create table public.audit_observations (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.audit_runs(id),
  sensor text not null check (sensor in ('S1','S2','RAINFALL','FIELD')),
  acquisition_key text not null,
  product_name text,
  provider text not null,
  acquired_at timestamptz,
  aggregation_start timestamptz,
  aggregation_end timestamptz,
  platform text,
  relative_orbit integer,
  orbit_direction text check (orbit_direction is null or orbit_direction in ('ASCENDING','DESCENDING')),
  incidence_angle_deg double precision,
  processing_version text,
  vv_median_db double precision,
  vh_median_db double precision,
  vv_iqr_db double precision,
  vh_iqr_db double precision,
  valid_pixel_count integer check (valid_pixel_count is null or valid_pixel_count >= 0),
  no_data_pixel_count integer check (no_data_pixel_count is null or no_data_pixel_count >= 0),
  valid_pixel_fraction double precision check (valid_pixel_fraction is null or (valid_pixel_fraction >= 0 and valid_pixel_fraction <= 1)),
  indices jsonb not null default '{}'::jsonb,
  quality_flags jsonb not null default '[]'::jsonb,
  provider_metadata jsonb not null default '{}'::jsonb,
  raw_response_path text,
  raw_response_sha256 text check (raw_response_sha256 is null or raw_response_sha256 ~ '^[0-9a-f]{64}$'),
  ingested_at timestamptz not null default now(),
  unique(run_id, sensor, acquisition_key)
);

create table public.audit_rainfall (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.audit_runs(id),
  observed_on date not null,
  provider text not null,
  dataset_version text not null,
  rainfall_mm double precision check (rainfall_mm is null or rainfall_mm >= 0),
  grid_cell_id text,
  spatial_resolution text,
  source_metadata jsonb not null default '{}'::jsonb,
  source_sha256 text check (source_sha256 is null or source_sha256 ~ '^[0-9a-f]{64}$'),
  ingested_at timestamptz not null default now(),
  unique(run_id, provider, dataset_version, observed_on, grid_cell_id)
);

create table public.audit_annotations (
  id uuid primary key default gen_random_uuid(),
  field_id uuid not null references public.audit_fields(id),
  annotation_type text not null check (annotation_type in ('planting','transplanting','irrigation','drainage_reported','harvest','field_visit','other')),
  occurred_at timestamptz not null,
  description text not null,
  source_document_path text,
  source_sha256 text check (source_sha256 is null or source_sha256 ~ '^[0-9a-f]{64}$'),
  reported_by text,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.audit_exports (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.audit_runs(id),
  format text not null check (format in ('pdf','docx','xlsx','json')),
  storage_path text not null,
  file_sha256 text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
  exported_at timestamptz not null default now(),
  exported_by uuid not null default auth.uid(),
  app_version text not null,
  client_ip_masked text,
  ip_geolocation jsonb,
  ip_geolocation_source text,
  privacy_notice_version text,
  metadata jsonb not null default '{}'::jsonb
);

create table public.audit_event_log (
  id bigint generated always as identity primary key,
  event_type text not null,
  entity_type text not null,
  entity_id text,
  actor_id uuid default auth.uid(),
  occurred_at timestamptz not null default now(),
  details jsonb not null default '{}'::jsonb
);

create index audit_boundaries_field_idx on public.audit_boundaries(field_id, version_no desc);
create index audit_runs_field_date_idx on public.audit_runs(field_id, monitoring_start, monitoring_end);
create index audit_observations_run_time_idx on public.audit_observations(run_id, acquired_at);
create index audit_observations_sensor_orbit_idx on public.audit_observations(run_id, sensor, relative_orbit, orbit_direction);
create index audit_rainfall_run_date_idx on public.audit_rainfall(run_id, observed_on);
create index audit_annotations_field_time_idx on public.audit_annotations(field_id, occurred_at);

create or replace function audit_private.reject_immutable_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Immutable audit evidence cannot be changed or deleted; create a new version or audit run.';
end;
$$;

create or replace function audit_private.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function audit_private.protect_completed_run()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status in ('completed','failed','cancelled') then
    raise exception 'Terminal audit runs are immutable; create a new audit run.';
  end if;
  if old.config_id is distinct from new.config_id
     or old.boundary_id is distinct from new.boundary_id
     or old.field_id is distinct from new.field_id
     or old.monitoring_start is distinct from new.monitoring_start
     or old.monitoring_end is distinct from new.monitoring_end then
    raise exception 'Run identity, boundary, date range and frozen configuration cannot be changed.';
  end if;
  return new;
end;
$$;

create trigger audit_fields_updated_at before update on public.audit_fields
for each row execute function audit_private.touch_updated_at();
create trigger audit_boundaries_immutable before update or delete on public.audit_boundaries
for each row execute function audit_private.reject_immutable_mutation();
create trigger audit_methodology_refs_immutable before update or delete on public.audit_methodology_refs
for each row execute function audit_private.reject_immutable_mutation();
create trigger audit_configs_immutable before update or delete on public.audit_configs
for each row execute function audit_private.reject_immutable_mutation();
create trigger audit_observations_immutable before update or delete on public.audit_observations
for each row execute function audit_private.reject_immutable_mutation();
create trigger audit_rainfall_immutable before update or delete on public.audit_rainfall
for each row execute function audit_private.reject_immutable_mutation();
create trigger audit_annotations_immutable before update or delete on public.audit_annotations
for each row execute function audit_private.reject_immutable_mutation();
create trigger audit_exports_immutable before update or delete on public.audit_exports
for each row execute function audit_private.reject_immutable_mutation();
create trigger audit_event_log_immutable before update or delete on public.audit_event_log
for each row execute function audit_private.reject_immutable_mutation();
create trigger audit_runs_terminal_protection before update on public.audit_runs
for each row execute function audit_private.protect_completed_run();

alter table public.audit_fields enable row level security;
alter table public.audit_boundaries enable row level security;
alter table public.audit_methodology_refs enable row level security;
alter table public.audit_configs enable row level security;
alter table public.audit_runs enable row level security;
alter table public.audit_observations enable row level security;
alter table public.audit_rainfall enable row level security;
alter table public.audit_annotations enable row level security;
alter table public.audit_exports enable row level security;
alter table public.audit_event_log enable row level security;

grant select, insert, update, delete on public.audit_fields, public.audit_boundaries,
  public.audit_methodology_refs, public.audit_configs, public.audit_runs,
  public.audit_observations, public.audit_rainfall, public.audit_annotations,
  public.audit_exports, public.audit_event_log to authenticated;
grant usage, select on sequence public.audit_event_log_id_seq to authenticated;
grant usage on schema audit_private to authenticated;
grant execute on function audit_private.is_authorized_admin() to authenticated;

create policy audit_fields_single_admin_all on public.audit_fields for all to authenticated
using (audit_private.is_authorized_admin()) with check (audit_private.is_authorized_admin());
create policy audit_boundaries_single_admin_all on public.audit_boundaries for all to authenticated
using (audit_private.is_authorized_admin()) with check (audit_private.is_authorized_admin());
create policy audit_methodology_refs_single_admin_all on public.audit_methodology_refs for all to authenticated
using (audit_private.is_authorized_admin()) with check (audit_private.is_authorized_admin());
create policy audit_configs_single_admin_all on public.audit_configs for all to authenticated
using (audit_private.is_authorized_admin()) with check (audit_private.is_authorized_admin());
create policy audit_runs_single_admin_all on public.audit_runs for all to authenticated
using (audit_private.is_authorized_admin()) with check (audit_private.is_authorized_admin());
create policy audit_observations_single_admin_all on public.audit_observations for all to authenticated
using (audit_private.is_authorized_admin()) with check (audit_private.is_authorized_admin());
create policy audit_rainfall_single_admin_all on public.audit_rainfall for all to authenticated
using (audit_private.is_authorized_admin()) with check (audit_private.is_authorized_admin());
create policy audit_annotations_single_admin_all on public.audit_annotations for all to authenticated
using (audit_private.is_authorized_admin()) with check (audit_private.is_authorized_admin());
create policy audit_exports_single_admin_all on public.audit_exports for all to authenticated
using (audit_private.is_authorized_admin()) with check (audit_private.is_authorized_admin());
create policy audit_event_log_single_admin_all on public.audit_event_log for all to authenticated
using (audit_private.is_authorized_admin()) with check (audit_private.is_authorized_admin());
