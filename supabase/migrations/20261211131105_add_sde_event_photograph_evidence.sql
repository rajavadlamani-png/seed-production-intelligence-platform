create table if not exists public.audit_sde_events (
  id uuid primary key default gen_random_uuid(),
  field_id uuid not null references public.audit_fields(id) on delete restrict,
  boundary_id uuid references public.audit_boundaries(id) on delete restrict,
  event_ref text not null unique,
  reported_sde_date date not null,
  source_record_reference text,
  photograph_status text not null default 'PENDING_INTAKE' check (photograph_status in ('ATTACHED','NOT_SUPPLIED','PENDING_INTAKE')),
  notes text, registered_by uuid not null default auth.uid(), registered_at timestamptz not null default now(),
  amended_at timestamptz, amendment_reason text,
  constraint audit_sde_event_ref_nonempty check (length(trim(event_ref)) > 0)
);
create index if not exists audit_sde_events_field_date_idx on public.audit_sde_events(field_id, reported_sde_date desc);
create table if not exists public.audit_sde_photographs (
  id uuid primary key default gen_random_uuid(),
  sde_event_id uuid not null references public.audit_sde_events(id) on delete restrict,
  storage_path text not null unique, original_filename text not null,
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp')),
  file_size_bytes bigint not null check (file_size_bytes > 0 and file_size_bytes <= 26214400),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  uploaded_at timestamptz not null default now(), uploaded_by uuid not null default auth.uid(),
  capture_timestamp_exif timestamp without time zone,
  gps_latitude double precision check (gps_latitude is null or gps_latitude between -90 and 90),
  gps_longitude double precision check (gps_longitude is null or gps_longitude between -180 and 180),
  metadata_extraction_status text not null default 'NOT_ATTEMPTED' check (metadata_extraction_status in ('EXTRACTED','NO_METADATA','UNSUPPORTED','FAILED','NOT_ATTEMPTED')),
  metadata_extraction_method text, visible_timestamp_text text, visible_timestamp_verified_by uuid, visible_timestamp_verified_at timestamptz,
  unique (sde_event_id, sha256)
);
create index if not exists audit_sde_photographs_event_idx on public.audit_sde_photographs(sde_event_id, uploaded_at);
alter table public.audit_sde_events enable row level security;
alter table public.audit_sde_photographs enable row level security;
create policy audit_sde_events_single_admin_all on public.audit_sde_events for all to authenticated using (audit_private.is_authorized_admin()) with check (audit_private.is_authorized_admin());
create policy audit_sde_photographs_single_admin_all on public.audit_sde_photographs for all to authenticated using (audit_private.is_authorized_admin()) with check (audit_private.is_authorized_admin());
update storage.buckets set allowed_mime_types=array['application/vnd.google-earth.kml+xml','application/vnd.google-earth.kmz','application/zip','application/xml','text/xml','application/json','text/csv','text/plain','application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','image/jpeg','image/png','image/webp'] where id='audit-evidence' and public=false;