create index if not exists audit_sde_events_boundary_id_idx
  on public.audit_sde_events(boundary_id)
  where boundary_id is not null;

create index if not exists audit_sde_moisture_extractions_run_id_idx
  on public.audit_sde_moisture_extractions(run_id)
  where run_id is not null;

create index if not exists audit_sde_moisture_extractions_field_id_idx
  on public.audit_sde_moisture_extractions(field_id);

create index if not exists audit_sde_moisture_extractions_boundary_id_idx
  on public.audit_sde_moisture_extractions(boundary_id);
