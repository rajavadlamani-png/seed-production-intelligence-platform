create table public.audit_projects (
  id uuid primary key default gen_random_uuid(),
  project_reference text not null unique,
  project_name text not null,
  proponent_name text,
  country text not null default 'India',
  project_start_date date,
  methodology_ref_id uuid references public.audit_methodology_refs(id),
  vcs_program_version text,
  vcs_template_family text check (vcs_template_family is null or vcs_template_family in ('VCS 4.7','VCS 5.0A','VCS 5.0B')),
  monitoring_plan_filename text,
  monitoring_plan_storage_path text,
  monitoring_plan_sha256 text check (monitoring_plan_sha256 is null or monitoring_plan_sha256 ~ '^[0-9a-f]{64}$'),
  vvb_name text,
  applicability_status text not null default 'NOT_ASSESSED'
    check (applicability_status in ('NOT_ASSESSED','REFERENCE_REVIEWED','VVB_CONFIRMED','NOT_APPLICABLE')),
  applicability_basis text,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);

alter table public.audit_fields
  add column project_id uuid references public.audit_projects(id);

alter table public.audit_runs
  add column project_id uuid references public.audit_projects(id),
  add column project_start_date_snapshot date,
  add column vcs_program_version_snapshot text,
  add column vcs_template_family_snapshot text
    check (vcs_template_family_snapshot is null or vcs_template_family_snapshot in ('VCS 4.7','VCS 5.0A','VCS 5.0B'));

create index audit_fields_project_idx on public.audit_fields(project_id);
create index audit_runs_project_idx on public.audit_runs(project_id);

alter table public.audit_projects enable row level security;
grant select,insert,update,delete on public.audit_projects to authenticated;
revoke all on public.audit_projects from anon,public;
create policy audit_projects_single_admin_all on public.audit_projects for all to authenticated
using (audit_private.is_authorized_admin()) with check (audit_private.is_authorized_admin());

create trigger audit_projects_immutable before update or delete on public.audit_projects
for each row execute function audit_private.reject_immutable_mutation();
