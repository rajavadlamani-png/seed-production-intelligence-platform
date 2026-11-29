-- Full imported KML polygon support for Sentinel-1 extraction.
-- buffer_m = 0 is a footprint sentinel, not a zero-metre circle.
-- Existing circular-buffer observations (10–500 m) remain unchanged.

alter table public.s1_backscatter_observations
  drop constraint if exists s1_backscatter_observations_buffer_m_check;

alter table public.s1_backscatter_observations
  add constraint s1_backscatter_observations_buffer_m_check
  check (buffer_m between 0 and 500);

-- Resolve the authoritative imported KML boundary by exact topological equality
-- with the saved Beta GPS boundary, within the same tenant. No centroid/circle
-- fallback is permitted. The source tables are managed by the field-boundary
-- module and are present in the connected application database.
create or replace function public.resolve_s1_kml_boundary_for_beta_field(
  p_field_record_id uuid
)
returns jsonb
language plpgsql
security invoker
set search_path = public, extensions
as $$
declare
  v_company_id uuid;
  v_points jsonb;
  v_line extensions.geometry;
  v_candidate extensions.geometry;
  v_matches jsonb;
  v_point_count integer;
begin
  select f.company_id, f.record_data -> 'boundaryPoints'
    into v_company_id, v_points
  from public.beta_field_records f
  where f.id = p_field_record_id;

  if not found then
    raise exception 'Beta field record not found.';
  end if;

  if jsonb_typeof(v_points) is distinct from 'array' then
    raise exception 'The Beta field record has no saved GPS boundary point array.';
  end if;

  with point_text as (
    select
      e.ordinality,
      e.point ->> 'lat' as lat_text,
      e.point ->> 'lon' as lon_text,
      e.point ->> 'accuracy' as accuracy_text
    from jsonb_array_elements(v_points) with ordinality as e(point, ordinality)
    where jsonb_typeof(e.point) = 'object'
  ),
  parsed_points as (
    select
      ordinality,
      case when lat_text ~ '^-?([0-9]+(\\.[0-9]*)?|\\.[0-9]+)$'
        then lat_text::double precision end as lat,
      case when lon_text ~ '^-?([0-9]+(\\.[0-9]*)?|\\.[0-9]+)$'
        then lon_text::double precision end as lon,
      case when accuracy_text ~ '^-?([0-9]+(\\.[0-9]*)?|\\.[0-9]+)$'
        then accuracy_text::double precision end as accuracy
    from point_text
  )
  select
    st_makeline(
      st_setsrid(st_makepoint(lon, lat), 4326)
      order by ordinality
    ),
    count(*)::integer
  into v_line, v_point_count
  from parsed_points
  where lat between -90 and 90
    and lon between -180 and 180
    and (accuracy is null or accuracy <= 30);

  if v_point_count < 3 or v_line is null then
    raise exception 'At least three valid saved GPS boundary points are required to resolve the imported KML polygon.';
  end if;

  if not st_isclosed(v_line) then
    v_line := st_addpoint(v_line, st_startpoint(v_line));
  end if;

  v_candidate := st_multi(
    st_collectionextract(
      st_makevalid(st_makepolygon(v_line)),
      3
    )
  );

  if v_candidate is null or st_isempty(v_candidate) then
    raise exception 'Saved GPS boundary points could not be converted to a valid polygon.';
  end if;

  select jsonb_agg(
    jsonb_build_object(
      'boundary_version_id', b.id,
      'field_id', f.id,
      'field_code', f.field_code,
      'source_reference', b.source_reference,
      'geometry_type', st_geometrytype(b.boundary),
      'geometry_srid', st_srid(b.boundary),
      'geometry_area_m2', st_area(b.boundary::geography),
      'geometry_vertex_count', st_npoints(b.boundary),
      'geometry_geojson', st_asgeojson(b.boundary, 9)::jsonb,
      'reference_lat', st_y(st_pointonsurface(b.boundary)),
      'reference_lon', st_x(st_pointonsurface(b.boundary))
    )
  )
  into v_matches
  from public.field_boundary_versions b
  join public.fields f on f.id = b.field_id
  where b.company_id = v_company_id
    and f.company_id = v_company_id
    and b.boundary is not null
    and st_srid(b.boundary) = 4326
    and st_isvalid(b.boundary)
    and st_equals(
      st_multi(st_collectionextract(st_makevalid(b.boundary), 3)),
      v_candidate
    );

  if coalesce(jsonb_array_length(v_matches), 0) <> 1 then
    raise exception
      'Expected exactly one valid imported KML boundary matching this field; found %. Extraction stopped without a circular or centroid fallback.',
      coalesce(jsonb_array_length(v_matches), 0);
  end if;

  return v_matches -> 0;
end;
$$;

revoke all on function public.resolve_s1_kml_boundary_for_beta_field(uuid)
  from public, anon, authenticated;
grant execute on function public.resolve_s1_kml_boundary_for_beta_field(uuid)
  to service_role;
