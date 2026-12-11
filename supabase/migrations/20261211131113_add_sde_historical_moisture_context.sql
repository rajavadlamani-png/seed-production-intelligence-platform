create table if not exists public.audit_sde_moisture_extractions (
 id uuid primary key default gen_random_uuid(),
 sde_event_id uuid not null references public.audit_sde_events(id) on delete restrict,
 run_id uuid references public.audit_runs(id) on delete restrict,
 field_id uuid not null references public.audit_fields(id) on delete restrict,
 boundary_id uuid not null references public.audit_boundaries(id) on delete restrict,
 requested_start date not null, requested_end date not null, provider text not null, product text not null,
 variable text not null, depth_interval text not null, units text not null,
 latitude double precision not null, longitude double precision not null, spatial_support text not null,
 retrieved_at timestamptz not null default now(), observation_count integer not null default 0,
 observations jsonb not null default '[]'::jsonb, source_metadata jsonb not null default '{}'::jsonb,
 response_sha256 text not null check (response_sha256 ~ '^[0-9a-f]{64}$'),
 processing_version text not null, requested_by uuid not null default auth.uid(),
 check (requested_start <= requested_end), check (requested_end - requested_start <= 365)
);
create index if not exists audit_sde_moisture_event_date_idx on public.audit_sde_moisture_extractions(sde_event_id, requested_start, requested_end);
alter table public.audit_sde_moisture_extractions enable row level security;
create policy audit_sde_moisture_extractions_single_admin_all on public.audit_sde_moisture_extractions for all to authenticated using (audit_private.is_authorized_admin()) with check (audit_private.is_authorized_admin());