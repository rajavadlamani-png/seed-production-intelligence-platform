
create table public.audit_model_registry (
  id uuid primary key default gen_random_uuid(),
  model_key text not null,
  model_version text not null,
  model_type text not null check (model_type in ('RULE_BASED','MACHINE_LEARNING','STATISTICAL')),
  intended_use text not null,
  prohibited_uses jsonb not null default '[]'::jsonb,
  algorithm_description text not null,
  feature_set jsonb not null default '[]'::jsonb,
  feature_relevance jsonb not null default '{}'::jsonb,
  training_data_description text,
  validation_protocol text not null,
  validation_metrics jsonb not null default '{}'::jsonb,
  validation_dataset_sha256 text check (validation_dataset_sha256 is null or validation_dataset_sha256 ~ '^[0-9a-f]{64}$'),
  model_artifact_sha256 text check (model_artifact_sha256 is null or model_artifact_sha256 ~ '^[0-9a-f]{64}$'),
  source_code_sha256 text check (source_code_sha256 is null or source_code_sha256 ~ '^[0-9a-f]{64}$'),
  status text not null check (status in ('NOT_VALIDATED','SYNTHETIC_TESTED','INTERNAL_VALIDATION','INDEPENDENTLY_VALIDATED','RETIRED')),
  limitations jsonb not null default '[]'::jsonb,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  unique(model_key,model_version)
);

create table public.audit_model_validation_runs (
  id uuid primary key default gen_random_uuid(),
  model_id uuid not null references public.audit_model_registry(id),
  validation_dataset_name text not null,
  validation_dataset_sha256 text not null check (validation_dataset_sha256 ~ '^[0-9a-f]{64}$'),
  split_method text not null check (split_method in ('SYNTHETIC_ONLY','SPATIAL_HOLDOUT','TEMPORAL_HOLDOUT','INDEPENDENT_HOLDOUT','SPATIAL_CROSS_VALIDATION')),
  reference_standard text not null,
  sample_count integer not null check (sample_count >= 0),
  metrics jsonb not null default '{}'::jsonb,
  confusion_matrix jsonb,
  false_positive_rate double precision check (false_positive_rate is null or false_positive_rate between 0 and 1),
  false_negative_rate double precision check (false_negative_rate is null or false_negative_rate between 0 and 1),
  accuracy double precision check (accuracy is null or accuracy between 0 and 1),
  validation_report_sha256 text check (validation_report_sha256 is null or validation_report_sha256 ~ '^[0-9a-f]{64}$'),
  independent_reviewer text,
  result_status text not null check (result_status in ('SYNTHETIC_TEST_ONLY','INTERNAL_VALIDATION','INDEPENDENT_VALIDATION')),
  limitations text not null,
  evaluated_at timestamptz not null default now()
);

alter table public.audit_model_registry enable row level security;
alter table public.audit_model_validation_runs enable row level security;
grant select,insert,update,delete on public.audit_model_registry,public.audit_model_validation_runs to authenticated;
revoke all on public.audit_model_registry,public.audit_model_validation_runs from anon,public;
create policy audit_model_registry_single_admin_all on public.audit_model_registry for all to authenticated
using (audit_private.is_authorized_admin()) with check (audit_private.is_authorized_admin());
create policy audit_model_validation_single_admin_all on public.audit_model_validation_runs for all to authenticated
using (audit_private.is_authorized_admin()) with check (audit_private.is_authorized_admin());

create trigger audit_model_registry_immutable before update or delete on public.audit_model_registry
for each row execute function audit_private.reject_immutable_mutation();
create trigger audit_model_validation_immutable before update or delete on public.audit_model_validation_runs
for each row execute function audit_private.reject_immutable_mutation();

alter table public.audit_runs
  add column model_id uuid references public.audit_model_registry(id),
  add column model_version_snapshot text;

create index audit_runs_model_idx on public.audit_runs(model_id);
create index audit_model_validation_model_idx on public.audit_model_validation_runs(model_id,evaluated_at desc);

create or replace function audit_private.snapshot_run_project_context()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  field_project_id uuid;
  project_row record;
  model_row record;
begin
  select project_id into field_project_id
  from public.audit_fields
  where id = new.field_id;

  if new.project_id is null then
    new.project_id := field_project_id;
  elsif field_project_id is not null and new.project_id <> field_project_id then
    raise exception 'Audit run project_id must match the field project_id.';
  end if;

  if new.project_id is not null then
    select project_start_date, methodology_ref_id, vcs_program_version, vcs_template_family
      into project_row
    from public.audit_projects
    where id = new.project_id;
    if not found then raise exception 'Audit project does not exist.'; end if;
    if new.methodology_ref_id is null then new.methodology_ref_id := project_row.methodology_ref_id; end if;
    new.project_start_date_snapshot := project_row.project_start_date;
    new.vcs_program_version_snapshot := project_row.vcs_program_version;
    new.vcs_template_family_snapshot := project_row.vcs_template_family;
  end if;

  if new.model_id is not null then
    select model_version into model_row from public.audit_model_registry where id = new.model_id;
    if not found then raise exception 'Audit model version does not exist.'; end if;
    new.model_version_snapshot := model_row.model_version;
  end if;
  return new;
end;
$$;
