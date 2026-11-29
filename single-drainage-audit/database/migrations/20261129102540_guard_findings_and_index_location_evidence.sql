create index audit_location_checks_boundary_idx on public.audit_location_checks(boundary_id);
create index audit_location_checks_source_idx on public.audit_location_checks(source_registry_id);

create trigger audit_findings_open_run before insert on public.audit_findings
for each row execute function audit_private.require_open_run();
create trigger audit_quality_checks_open_run before insert on public.audit_quality_checks
for each row execute function audit_private.require_open_run();
create trigger audit_sensitivity_open_run before insert on public.audit_sensitivity_results
for each row execute function audit_private.require_open_run();
