create or replace function public.create_audit_field_with_boundary(
  p_field_code text,
  p_crop text,
  p_village text,
  p_district text,
  p_state text,
  p_country text,
  p_is_synthetic boolean,
  p_notes text,
  p_original_filename text,
  p_source_sha256 text,
  p_storage_path text,
  p_geometry_geojson jsonb
)
returns table (
  field_id uuid,
  boundary_id uuid,
  area_m2 double precision,
  vertex_count integer
)
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  new_field_id uuid;
  new_boundary_id uuid;
begin
  if not audit_private.is_authorized_admin() then
    raise exception 'Not authorized to create audit fields.';
  end if;

  if nullif(btrim(p_field_code), '') is null then
    raise exception 'Field code is required.';
  end if;
  if nullif(btrim(p_original_filename), '') is null then
    raise exception 'Original KML filename is required.';
  end if;
  if p_source_sha256 is null or p_source_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'A lowercase SHA-256 hash of the original KML is required.';
  end if;
  if nullif(btrim(p_storage_path), '') is null then
    raise exception 'Private evidence storage path is required.';
  end if;
  if p_geometry_geojson is null
     or p_geometry_geojson->>'type' not in ('Polygon','MultiPolygon') then
    raise exception 'KML must produce a GeoJSON Polygon or MultiPolygon.';
  end if;

  insert into public.audit_fields (
    field_code, crop, village, district, state, country,
    is_synthetic, notes, location_verified_status
  )
  values (
    btrim(p_field_code),
    coalesce(nullif(btrim(p_crop), ''), 'Paddy'),
    nullif(btrim(p_village), ''),
    nullif(btrim(p_district), ''),
    nullif(btrim(p_state), ''),
    coalesce(nullif(btrim(p_country), ''), 'India'),
    coalesce(p_is_synthetic, false),
    nullif(btrim(p_notes), ''),
    'UNABLE_TO_VERIFY'
  )
  returning id into new_field_id;

  insert into public.audit_boundaries (
    field_id, version_no, original_filename, storage_path,
    source_sha256, geometry_geojson, geometry_bbox, geometry_validation
  )
  values (
    new_field_id, 1, btrim(p_original_filename), btrim(p_storage_path),
    p_source_sha256, p_geometry_geojson,
    array[0::double precision,0::double precision,0::double precision,0::double precision],
    jsonb_build_object(
      'source_format','KML',
      'source_sha256',p_source_sha256,
      'validation_stage','POSTGIS_TRIGGER'
    )
  )
  returning id into new_boundary_id;

  return query
    select b.field_id, b.id, b.area_m2, b.vertex_count
    from public.audit_boundaries b
    where b.id = new_boundary_id;
end;
$function$;

revoke all on function public.create_audit_field_with_boundary(
  text,text,text,text,text,text,boolean,text,text,text,text,jsonb
) from public, anon;

grant execute on function public.create_audit_field_with_boundary(
  text,text,text,text,text,text,boolean,text,text,text,text,jsonb
) to authenticated;
