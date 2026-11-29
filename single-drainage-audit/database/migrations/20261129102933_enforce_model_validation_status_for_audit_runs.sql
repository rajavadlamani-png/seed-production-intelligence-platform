create or replace function audit_private.protect_completed_run()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status in ('completed','failed','cancelled') then
    raise exception 'Terminal audit runs are immutable; create a new audit run.';
  end if;
  if old.config_id is distinct from new.config_id
     or old.boundary_id is distinct from new.boundary_id
     or old.field_id is distinct from new.field_id
     or old.project_id is distinct from new.project_id
     or old.methodology_ref_id is distinct from new.methodology_ref_id
     or old.model_id is distinct from new.model_id
     or old.model_version_snapshot is distinct from new.model_version_snapshot
     or old.project_start_date_snapshot is distinct from new.project_start_date_snapshot
     or old.vcs_program_version_snapshot is distinct from new.vcs_program_version_snapshot
     or old.vcs_template_family_snapshot is distinct from new.vcs_template_family_snapshot
     or old.monitoring_start is distinct from new.monitoring_start
     or old.monitoring_end is distinct from new.monitoring_end
     or old.app_version is distinct from new.app_version
     or old.worker_versions is distinct from new.worker_versions
     or old.program_applicability is distinct from new.program_applicability then
    raise exception 'Run identity, project, boundary, methodology, model, dates and frozen configuration cannot be changed.';
  end if;
  return new;
end;
$$;

create or replace function audit_private.snapshot_run_project_context()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  field_project_id uuid;
  field_is_synthetic boolean;
  project_row record;
  model_row record;
begin
  select project_id,is_synthetic into field_project_id,field_is_synthetic
  from public.audit_fields
  where id = new.field_id;

  if new.project_id is null then
    new.project_id := field_project_id;
  elsif field_project_id is not null and new.project_id <> field_project_id then
    raise exception 'Audit run project_id must match the field project_id.';
  end if;

  if new.project_id is not null then
    select project_start_date,methodology_ref_id,vcs_program_version,vcs_template_family
      into project_row
    from public.audit_projects
    where id = new.project_id;
    if not found then raise exception 'Audit project does not exist.'; end if;
    if new.methodology_ref_id is null then new.methodology_ref_id := project_row.methodology_ref_id; end if;
    new.project_start_date_snapshot := project_row.project_start_date;
    new.vcs_program_version_snapshot := project_row.vcs_program_version;
    new.vcs_template_family_snapshot := project_row.vcs_template_family;
  end if;

  if new.model_id is null then
    raise exception 'An explicit versioned screening model is required for every audit run.';
  end if;

  select model_version,status into model_row
  from public.audit_model_registry
  where id = new.model_id;
  if not found then raise exception 'Audit model version does not exist.'; end if;

  if field_is_synthetic is true then
    if model_row.status not in ('SYNTHETIC_TESTED','INDEPENDENTLY_VALIDATED') then
      raise exception 'Synthetic fields require a model version with at least synthetic test status.';
    end if;
  else
    if model_row.status <> 'INDEPENDENTLY_VALIDATED' then
      raise exception 'Non-synthetic fields require an independently validated model version. Current model status: %', model_row.status;
    end if;
  end if;

  new.model_version_snapshot := model_row.model_version;
  return new;
end;
$$;
