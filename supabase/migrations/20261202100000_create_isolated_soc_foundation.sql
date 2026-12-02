-- Phase 1: isolated Soil Carbon Intelligence foundation.
-- This migration creates only soc_* objects. It does not alter SDE tables,
-- policies, functions, views, storage buckets, or existing application routes.
--
-- The repository's local-stack test database intentionally represents the
-- seed-production/tenant schema and may not install the separate ANVORA SDE
-- schema. Field and boundary identifiers are therefore stored as opaque UUID
-- references in this additive foundation. The application/service layer must
-- validate them against the SDE registry where that schema is installed.
-- This keeps the migration portable and avoids hard dependencies on SDE tables.

create table public.soc_assessments (
  id uuid primary key default gen_random_uuid(),
  field_id uuid not null,
  boundary_id uuid not null,
  assessment_depth_top_cm numeric(6,2) not null default 0 check (assessment_depth_top_cm = 0),
  assessment_depth_bottom_cm numeric(6,2) not null default 30 check (assessment_depth_bottom_cm = 30),
  assessment_frequency text not null default 'ANNUAL' check (assessment_frequency = 'ANNUAL'),
  status text not null default 'DRAFT' check (status in ('DRAFT','BASELINE_PENDING','BASELINE_READY','PAUSED','ARCHIVED')),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  notes text
);

create index soc_assessments_field_created_idx
  on public.soc_assessments(field_id, created_at desc);
create index soc_assessments_boundary_idx
  on public.soc_assessments(boundary_id);

create table public.soc_baselines (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.soc_assessments(id) on delete restrict,
  baseline_date date not null,
  depth_top_cm numeric(6,2) not null default 0 check (depth_top_cm = 0),
  depth_bottom_cm numeric(6,2) not null default 30 check (depth_bottom_cm = 30),
  provider text not null,
  provider_product text,
  provider_version text,
  source_resolution_m numeric(10,2) check (source_resolution_m is null or source_resolution_m > 0),
  source_reference text,
  source_retrieved_at timestamptz,
  source_metadata jsonb not null default '{}'::jsonb,
  uncertainty_metadata jsonb not null default '{}'::jsonb,
  status text not null default 'INGESTED' check (status in ('INGESTED','VALIDATED','REJECTED','SUPERSEDED')),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint soc_baselines_depth_order check (depth_top_cm < depth_bottom_cm)
);

create index soc_baselines_assessment_date_idx
  on public.soc_baselines(assessment_id, baseline_date desc, created_at desc);

create table public.soc_baseline_layers (
  id uuid primary key default gen_random_uuid(),
  baseline_id uuid not null references public.soc_baselines(id) on delete restrict,
  layer_order smallint not null check (layer_order > 0),
  depth_top_cm numeric(6,2) not null check (depth_top_cm >= 0),
  depth_bottom_cm numeric(6,2) not null check (depth_bottom_cm > depth_top_cm and depth_bottom_cm <= 30),
  soc_concentration_g_kg numeric(10,4) check (soc_concentration_g_kg is null or soc_concentration_g_kg >= 0),
  bulk_density_g_cm3 numeric(8,5) check (bulk_density_g_cm3 is null or bulk_density_g_cm3 > 0),
  clay_fraction numeric(8,6) check (clay_fraction is null or clay_fraction between 0 and 1),
  coarse_fragment_fraction numeric(8,6) check (coarse_fragment_fraction is null or coarse_fragment_fraction between 0 and 1),
  property_units jsonb not null default '{}'::jsonb,
  property_uncertainty jsonb not null default '{}'::jsonb,
  source_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint soc_baseline_layers_order_unique unique (baseline_id, layer_order)
);

create index soc_baseline_layers_baseline_depth_idx
  on public.soc_baseline_layers(baseline_id, depth_top_cm, depth_bottom_cm);

create table public.soc_model_versions (
  id uuid primary key default gen_random_uuid(),
  model_name text not null,
  model_version text not null,
  implementation_language text,
  source_repository text,
  source_commit text,
  licence_identifier text,
  validation_status text not null default 'REFERENCE_ONLY'
    check (validation_status in ('REFERENCE_ONLY','REFERENCE_TESTED','LOCALLY_VALIDATED','RETIRED')),
  configuration jsonb not null default '{}'::jsonb,
  configuration_sha256 text check (configuration_sha256 is null or configuration_sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  unique (model_name, model_version)
);

comment on table public.soc_assessments is
  'Independent SOC assessment records. Field and boundary UUID references are validated by the service layer against the configured field registry. Separate from Single Drainage Audit runs.';
comment on table public.soc_baselines is
  'Versioned baseline source snapshots for 0-30 cm SOC assessment. Source resolution and uncertainty are explicit; values are not represented as field measurements.';
comment on table public.soc_baseline_layers is
  'Depth-resolved baseline soil properties with explicit units and uncertainty metadata. Layer stocks are not calculated until source units and correction conventions are validated.';
comment on table public.soc_model_versions is
  'Versioned registry for SOC model implementations and configurations; registration does not imply scientific validation.';

alter table public.soc_assessments enable row level security;
alter table public.soc_baselines enable row level security;
alter table public.soc_baseline_layers enable row level security;
alter table public.soc_model_versions enable row level security;

revoke all on public.soc_assessments, public.soc_baselines, public.soc_baseline_layers, public.soc_model_versions from anon;
revoke insert, update, delete, truncate, references, trigger
  on public.soc_assessments, public.soc_baselines, public.soc_baseline_layers, public.soc_model_versions
  from authenticated;
grant select on public.soc_assessments, public.soc_baselines, public.soc_baseline_layers, public.soc_model_versions to authenticated;
grant all on public.soc_assessments, public.soc_baselines, public.soc_baseline_layers, public.soc_model_versions to service_role;

create policy soc_assessments_admin_all on public.soc_assessments
  for all to authenticated
  using (audit_private.is_authorized_admin())
  with check (audit_private.is_authorized_admin());
create policy soc_baselines_admin_all on public.soc_baselines
  for all to authenticated
  using (audit_private.is_authorized_admin())
  with check (audit_private.is_authorized_admin());
create policy soc_baseline_layers_admin_all on public.soc_baseline_layers
  for all to authenticated
  using (audit_private.is_authorized_admin())
  with check (audit_private.is_authorized_admin());
create policy soc_model_versions_admin_all on public.soc_model_versions
  for all to authenticated
  using (audit_private.is_authorized_admin())
  with check (audit_private.is_authorized_admin());
