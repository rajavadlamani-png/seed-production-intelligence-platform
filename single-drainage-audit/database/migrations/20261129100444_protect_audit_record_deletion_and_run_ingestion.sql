create or replace function audit_private.prevent_delete()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Audit records cannot be deleted. Create a superseding version or a new run.';
end;
$$;

create or replace function audit_private.require_open_run()
returns trigger language plpgsql set search_path = '' as $$
declare current_status text;
begin
  select status into current_status from public.audit_runs where id = new.run_id;
  if current_status is distinct from 'running' then
    raise exception 'Satellite observations and rainfall can only be appended while an audit run is running.';
  end if;
  return new;
end;
$$;

create trigger audit_fields_no_delete before delete on public.audit_fields
for each row execute function audit_private.prevent_delete();

create trigger audit_runs_no_delete before delete on public.audit_runs
for each row execute function audit_private.prevent_delete();

create trigger audit_observations_open_run before insert on public.audit_observations
for each row execute function audit_private.require_open_run();

create trigger audit_rainfall_open_run before insert on public.audit_rainfall
for each row execute function audit_private.require_open_run();
