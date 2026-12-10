create table public.audit_findings (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.audit_runs(id),
  sequence_no integer not null check (sequence_no > 0),
  sequence_status text not null check (sequence_status in (
    'candidate_sequence','end_of_season_ambiguous','interrupted_by_uncertain_observation',
    'duration_outside_window','duration_upper_bound_exceeds_window',
    'insufficient_temporal_evidence','open_sequence'
  )),
  finding_grade text not null check (finding_grade in ('Not supported','Possible','Probable','Satellite-consistent')),
  preceding_wet_at timestamptz,
  first_dry_compatible_at timestamptz,
  last_dry_compatible_at timestamptz,
  following_wet_at timestamptz,
  minimum_observed_days double precision,
  maximum_possible_days double precision,
  probability_at_least_one_observation double precision check (probability_at_least_one_observation is null or probability_at_least_one_observation between 0 and 1),
  probability_at_least_two_observations double precision check (probability_at_least_two_observations is null or probability_at_least_two_observations between 0 and 1),
  dry_observation_count integer not null default 0 check (dry_observation_count >= 0),
  evidence_streams jsonb not null default '[]'::jsonb,
  quality_flags jsonb not null default '[]'::jsonb,
  explanation text not null,
  config_sha256 text not null check (config_sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  unique(run_id, sequence_no)
);

create table public.audit_quality_checks (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.audit_runs(id),
  check_code text not null,
  severity text not null check (severity in ('INFO','WARNING','BLOCKER')),
  result text not null check (result in ('PASS','FLAG','BLOCKED','NOT_EVALUATED')),
  observed_value jsonb,
  expected_or_threshold jsonb,
  explanation text not null,
  source_observation_ids uuid[] not null default '{}',
  checked_at timestamptz not null default now(),
  unique(run_id, check_code)
);

create table public.audit_sensitivity_results (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.audit_runs(id),
  scenario_key text not null,
  scenario_parameters jsonb not null,
  finding text not null check (finding in ('Not supported','Possible','Probable','Satellite-consistent')),
  result_summary jsonb not null,
  scenario_config_sha256 text not null check (scenario_config_sha256 ~ '^[0-9a-f]{64}$'),
  evaluated_at timestamptz not null default now(),
  unique(run_id, scenario_key)
);

create table public.audit_location_checks (
  id uuid primary key default gen_random_uuid(),
  field_id uuid not null references public.audit_fields(id),
  boundary_id uuid not null references public.audit_boundaries(id),
  source_registry_id uuid references public.audit_source_registry(id),
  point_longitude double precision not null check (point_longitude between -180 and 180),
  point_latitude double precision not null check (point_latitude between -90 and 90),
  stored_village text,
  stored_district text,
  stored_state text,
  resolved_village text,
  resolved_district text,
  resolved_state text,
  status text not null check (status in ('MATCH','DISTRICT_MISMATCH','STATE_MISMATCH','UNABLE_TO_VERIFY')),
  distance_from_stored_district_km double precision check (distance_from_stored_district_km is null or distance_from_stored_district_km >= 0),
  source_data_version text,
  source_data_sha256 text check (source_data_sha256 is null or source_data_sha256 ~ '^[0-9a-f]{64}$'),
  checked_at timestamptz not null default now(),
  override_reason text,
  overridden_by uuid,
  overridden_at timestamptz,
  details jsonb not null default '{}'::jsonb,
  check (
    (overridden_at is null and overridden_by is null and override_reason is null)
    or
    (overridden_at is not null and overridden_by is not null and length(trim(override_reason)) > 0)
  )
);

create index audit_findings_run_idx on public.audit_findings(run_id,sequence_no);
create index audit_quality_checks_run_idx on public.audit_quality_checks(run_id,severity,result);
create index audit_sensitivity_run_idx on public.audit_sensitivity_results(run_id,scenario_key);
create index audit_location_checks_field_idx on public.audit_location_checks(field_id,checked_at desc);

alter table public.audit_findings enable row level security;
alter table public.audit_quality_checks enable row level security;
alter table public.audit_sensitivity_results enable row level security;
alter table public.audit_location_checks enable row level security;

grant select,insert,update,delete on public.audit_findings,public.audit_quality_checks,
  public.audit_sensitivity_results,public.audit_location_checks to authenticated;
revoke all on public.audit_findings,public.audit_quality_checks,
  public.audit_sensitivity_results,public.audit_location_checks from anon,public;

create policy audit_findings_single_admin_all on public.audit_findings for all to authenticated
using (audit_private.is_authorized_admin()) with check (audit_private.is_authorized_admin());
create policy audit_quality_checks_single_admin_all on public.audit_quality_checks for all to authenticated
using (audit_private.is_authorized_admin()) with check (audit_private.is_authorized_admin());
create policy audit_sensitivity_results_single_admin_all on public.audit_sensitivity_results for all to authenticated
using (audit_private.is_authorized_admin()) with check (audit_private.is_authorized_admin());
create policy audit_location_checks_single_admin_all on public.audit_location_checks for all to authenticated
using (audit_private.is_authorized_admin()) with check (audit_private.is_authorized_admin());

create trigger audit_findings_immutable before update or delete on public.audit_findings
for each row execute function audit_private.reject_immutable_mutation();
create trigger audit_quality_checks_immutable before update or delete on public.audit_quality_checks
for each row execute function audit_private.reject_immutable_mutation();
create trigger audit_sensitivity_results_immutable before update or delete on public.audit_sensitivity_results
for each row execute function audit_private.reject_immutable_mutation();
create trigger audit_location_checks_immutable before update or delete on public.audit_location_checks
for each row execute function audit_private.reject_immutable_mutation();
