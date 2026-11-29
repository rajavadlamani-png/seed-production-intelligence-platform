revoke all on public.audit_fields, public.audit_boundaries, public.audit_methodology_refs,
  public.audit_configs, public.audit_runs, public.audit_observations,
  public.audit_rainfall, public.audit_annotations, public.audit_exports,
  public.audit_event_log from anon, public;

create index audit_boundaries_supersedes_idx on public.audit_boundaries(supersedes_boundary_id);
create index audit_exports_run_idx on public.audit_exports(run_id);
create index audit_runs_boundary_idx on public.audit_runs(boundary_id);
create index audit_runs_config_idx on public.audit_runs(config_id);
create index audit_runs_methodology_ref_idx on public.audit_runs(methodology_ref_id);
