create or replace function audit_private.validate_location_check()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  boundary_field_id uuid;
  field_point extensions.geometry;
  source_family_value text;
begin
  select b.field_id, extensions.ST_PointOnSurface(b.geom)
    into boundary_field_id, field_point
  from public.audit_boundaries b
  where b.id = new.boundary_id;

  if boundary_field_id is null then
    raise exception 'Boundary does not exist.';
  end if;
  if boundary_field_id <> new.field_id then
    raise exception 'Location check field_id must match the field_id of boundary_id.';
  end if;

  new.point_longitude := extensions.ST_X(field_point);
  new.point_latitude := extensions.ST_Y(field_point);

  if new.source_registry_id is not null then
    select source_family into source_family_value
    from public.audit_source_registry
    where id = new.source_registry_id;
    if source_family_value is distinct from 'ADMIN_BOUNDARIES' then
      raise exception 'Location checks must reference an administrative-boundary source.';
    end if;
  end if;

  if new.status = 'UNABLE_TO_VERIFY' then
    if new.resolved_state is not null or new.resolved_district is not null or new.resolved_village is not null then
      raise exception 'UNABLE_TO_VERIFY records must not contain unverified resolved administrative labels.';
    end if;
  elsif new.source_registry_id is null or new.resolved_state is null or new.resolved_district is null then
    raise exception 'A verified administrative comparison requires a source, resolved state and resolved district.';
  end if;

  if new.overridden_at is not null and new.status not in ('DISTRICT_MISMATCH','STATE_MISMATCH') then
    raise exception 'Only a recorded mismatch may carry an administrative override.';
  end if;

  return new;
end;
$$;

create trigger audit_location_check_validate
before insert on public.audit_location_checks
for each row execute function audit_private.validate_location_check();

create or replace function audit_private.apply_location_check_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.audit_fields
  set location_verified_status = new.status
  where id = new.field_id;
  return new;
end;
$$;

create trigger audit_location_check_apply_status
after insert on public.audit_location_checks
for each row execute function audit_private.apply_location_check_status();
