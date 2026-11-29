-- Immutable, per-field evidence retained for each fresh Sentinel-1 + Sentinel-2 audit run.
create table if not exists public.drainage_audit_runs (
  id uuid primary key default gen_random_uuid(),
  audit_run_id uuid not null,
  company_id uuid not null references public.companies(id) on delete restrict,
  field_record_id uuid not null references public.beta_field_records(id) on delete restrict,
  field_no text not null,
  created_by uuid not null references auth.users(id) on delete restrict,
  requested_at timestamptz not null,
  completed_at timestamptz,
  date_from date not null,
  date_to date not null,
  status text not null check (status in ('completed','partial','failed')),
  boundary_version_id uuid,
  boundary_geojson jsonb not null,
  sentinel1_provider text,
  sentinel1_requested_at timestamptz,
  sentinel1_measured_at timestamptz,
  sentinel1_response jsonb not null,
  sentinel2_provider text,
  sentinel2_requested_at timestamptz,
  sentinel2_measured_at timestamptz,
  sentinel2_response jsonb not null,
  evidence_sha256 text not null check (evidence_sha256 ~ '^[0-9a-f]{64}$'),
  processing_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint drainage_audit_runs_date_order check (date_from <= date_to),
  constraint drainage_audit_runs_run_field_unique unique (audit_run_id, field_record_id)
);

comment on table public.drainage_audit_runs is
  'Append-only audit evidence snapshots. Each row retains fresh provider responses for both sensors and the exact field boundary used; operational observation tables are not modified by this workflow.';
comment on column public.drainage_audit_runs.requested_at is
  'Platform timestamp when this audit run was requested; distinct from satellite acquisition/measurement timestamps.';
comment on column public.drainage_audit_runs.evidence_sha256 is
  'SHA-256 of the serialized evidence payload stored in this row.';

create index if not exists drainage_audit_runs_company_field_date_idx
  on public.drainage_audit_runs (company_id, field_record_id, date_from, date_to, created_at desc);
create index if not exists drainage_audit_runs_audit_run_idx
  on public.drainage_audit_runs (audit_run_id);

alter table public.drainage_audit_runs enable row level security;
revoke insert, update, delete, truncate, references, trigger on public.drainage_audit_runs from anon, authenticated;
revoke update, delete, truncate, references, trigger on public.drainage_audit_runs from service_role;
grant select on public.drainage_audit_runs to authenticated;
grant select, insert on public.drainage_audit_runs to service_role;

create or replace function public.reject_drainage_audit_run_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog
as $audit_guard$
begin
  raise exception 'drainage_audit_runs evidence snapshots are append-only';
end;
$audit_guard$;
revoke all on function public.reject_drainage_audit_run_mutation() from public, anon, authenticated;
create trigger drainage_audit_runs_append_only
before update or delete on public.drainage_audit_runs
for each row execute function public.reject_drainage_audit_run_mutation();

drop policy if exists drainage_audit_runs_member_select on public.drainage_audit_runs;
create policy drainage_audit_runs_member_select
on public.drainage_audit_runs
for select
to authenticated
using (
  exists (
    select 1
    from public.company_memberships m
    where m.company_id = drainage_audit_runs.company_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  )
);
