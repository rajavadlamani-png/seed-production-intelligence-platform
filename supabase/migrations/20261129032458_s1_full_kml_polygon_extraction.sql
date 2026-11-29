-- Full imported KML polygon support for Sentinel-1 extraction.
-- buffer_m = 0 is a footprint sentinel, not a zero-metre circle.
-- Existing circular-buffer observations (10–500 m) remain unchanged.

alter table public.s1_backscatter_observations
  drop constraint if exists s1_backscatter_observations_buffer_m_check;

alter table public.s1_backscatter_observations
  add constraint s1_backscatter_observations_buffer_m_check
  check (buffer_m between 0 and 500);

comment on column public.s1_backscatter_observations.buffer_m is
  '0 denotes the complete imported KML Polygon/MultiPolygon footprint; positive values denote a circular buffer radius in metres for legacy processing versions.';

-- Resolve the authoritative imported KML boundary by strict metric geometric tolerance
-- with the saved Beta GPS boundary, within the same tenant. No centroid/circle
-- fallback is permitted. The field-boundary module owns the source tables.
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
  v_point_count integer;
  v_candidate_geojson jsonb;
  v_matches jsonb;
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
      case when lat_text ~ '^-?([0-9]+(\.[0-9]*)?|\.[0-9]+)$'
        then lat_text::double precision end as lat,
      case when lon_text ~ '^-?([0-9]+(\.[0-9]*)?|\.[0-9]+)$'
        then lon_text::double precision end as lon,
      case when accuracy_text ~ '^-?([0-9]+(\.[0-9]*)?|\.[0-9]+)$'
        then accuracy_text::double precision end as accuracy
    from point_text
  ),
  line_data as (
    select
      st_makeline(
        st_setsrid(st_makepoint(lon, lat), 4326)
        order by ordinality
      ) as line,
      count(*)::integer as point_count
    from parsed_points
    where lat between -90 and 90
      and lon between -180 and 180
      and (accuracy is null or accuracy <= 30)
  ),
  closed_line as (
    select
      case when st_isclosed(line) then line
        else st_addpoint(line, st_startpoint(line)) end as line,
      point_count
    from line_data
  ),
  candidate as (
    select
      st_multi(st_collectionextract(st_makevalid(st_makepolygon(line)), 3)) as geom,
      point_count
    from closed_line
    where line is not null and point_count >= 3
  )
  select
    point_count,
    case when not st_isempty(geom) then st_asgeojson(geom, 15)::jsonb end
  into v_point_count, v_candidate_geojson
  from candidate;

  if coalesce(v_point_count, 0) < 3 or v_candidate_geojson is null then
    raise exception 'Saved GPS boundary points could not be converted to a valid polygon.';
  end if;

  execute $query$
    with target as (
      select st_multi(
        st_collectionextract(st_makevalid(st_geomfromgeojson($1)), 3)
      ) as geom
    ),
    boundary_candidates as (
      select
        b.id,
        b.source_reference,
        b.boundary,
        f.id as field_id,
        f.field_code,
        st_multi(st_collectionextract(st_makevalid(b.boundary), 3)) as geom
      from public.field_boundary_versions b
      join public.fields f on f.id = b.field_id
      where b.company_id = $2
        and f.company_id = $2
        and b.boundary is not null
        and st_srid(b.boundary) = 4326
        and st_isvalid(b.boundary)
    ),
    compared as (
      select
        bc.*,
        t.geom as target_geom,
        (
          case when st_y(st_pointonsurface(t.geom)) < 0 then 32700 else 32600 end
          + floor((st_x(st_pointonsurface(t.geom)) + 180) / 6)::integer + 1
        )::integer as metric_srid
      from boundary_candidates bc
      cross join target t
    )
    select jsonb_agg(
      jsonb_build_object(
        'boundary_version_id', c.id,
        'field_id', c.field_id,
        'field_code', c.field_code,
        'source_reference', c.source_reference,
        'geometry_type', st_geometrytype(c.boundary),
        'geometry_srid', st_srid(c.boundary),
        'geometry_area_m2', st_area(c.boundary::geography),
        'geometry_vertex_count', st_npoints(c.boundary),
        'geometry_geojson', st_asgeojson(c.boundary, 15)::jsonb,
        'reference_lat', st_y(st_pointonsurface(c.boundary)),
        'reference_lon', st_x(st_pointonsurface(c.boundary))
      )
    )
    from compared c
    where st_area(st_symdifference(c.geom, c.target_geom)::geography) <= 0.01
      and st_hausdorffdistance(
        st_transform(c.geom, c.metric_srid),
        st_transform(c.target_geom, c.metric_srid),
        0.25
      ) <= 0.01
  $query$
  into v_matches
  using v_candidate_geojson::text, v_company_id;

  if coalesce(jsonb_array_length(v_matches), 0) <> 1 then
    raise exception
      'Expected exactly one valid imported KML boundary within the strict geometric tolerance for this field; found %. Extraction stopped without a circular or centroid fallback.',
      coalesce(jsonb_array_length(v_matches), 0);
  end if;

  return v_matches -> 0;
end;
$$;

revoke all on function public.resolve_s1_kml_boundary_for_beta_field(uuid)
  from public, anon, authenticated;
grant execute on function public.resolve_s1_kml_boundary_for_beta_field(uuid)
  to service_role;
