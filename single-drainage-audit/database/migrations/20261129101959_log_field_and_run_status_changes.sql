create or replace function audit_private.log_field_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into public.audit_event_log(event_type,entity_type,entity_id,actor_id,details)
  values (
    'FIELD_METADATA_UPDATED',
    'audit_field',
    new.id::text,
    auth.uid(),
    jsonb_build_object('before',to_jsonb(old),'after',to_jsonb(new))
  );
  return new;
end;
$$;

create or replace function audit_private.log_run_status_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status is distinct from new.status then
    insert into public.audit_event_log(event_type,entity_type,entity_id,actor_id,details)
    values (
      'AUDIT_RUN_STATUS_CHANGED',
      'audit_run',
      new.id::text,
      auth.uid(),
      jsonb_build_object('from',old.status,'to',new.status,'completed_at',new.completed_at)
    );
  end if;
  return new;
end;
$$;

create trigger audit_fields_change_log
after update on public.audit_fields
for each row execute function audit_private.log_field_change();

create trigger audit_runs_status_log
after update on public.audit_runs
for each row execute function audit_private.log_run_status_change();
