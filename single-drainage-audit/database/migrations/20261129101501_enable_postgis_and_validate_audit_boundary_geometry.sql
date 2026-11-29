
create extension if not exists postgis with schema extensions;

alter table public.audit_boundaries
  add column geom extensions.geometry(Geometry,4326);

create or replace function audit_private.validate_audit_boundary_geometry()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  geom_type text;
  valid_reason text;
  bbox_geom extensions.geometry;
begin
  new.geom := extensions.ST_SetSRID(
    extensions.ST_GeomFromGeoJSON(new.geometry_geojson::text),
    4326
  );

  if new.geom is null or extensions.ST_IsEmpty(new.geom) then
    raise exception 'Boundary geometry is empty.';
  end if;

  geom_type := extensions.ST_GeometryType(new.geom);
  if geom_type not in ('ST_Polygon','ST_MultiPolygon') then
    raise exception 'Boundary geometry must be Polygon or MultiPolygon.';
  end if;

  if not extensions.ST_IsValid(new.geom) then
    valid_reason := extensions.ST_IsValidReason(new.geom);
    raise exception 'Invalid polygon topology: %', valid_reason;
  end if;

  bbox_geom := extensions.ST_Envelope(new.geom);
  new.geometry_bbox := array[
    extensions.ST_XMin(bbox_geom),
    extensions.ST_YMin(bbox_geom),
    extensions.ST_XMax(bbox_geom),
    extensions.ST_YMax(bbox_geom)
  ];
  new.area_m2 := extensions.ST_Area(new.geom::extensions.geography);
  new.vertex_count := extensions.ST_NPoints(new.geom);
  new.geometry_validation := coalesce(new.geometry_validation,'{}'::jsonb)
    || jsonb_build_object(
      'postgis_valid', true,
      'validity_reason', 'Valid Geometry',
      'srid', 4326,
      'geometry_type', geom_type,
      'area_method', 'PostGIS geography ST_Area',
      'validated_at', now()
    );
  return new;
end;
$$;

create trigger audit_boundaries_validate_geometry
before insert on public.audit_boundaries
for each row execute function audit_private.validate_audit_boundary_geometry();

create index audit_boundaries_geom_gix
on public.audit_boundaries using gist (geom);
