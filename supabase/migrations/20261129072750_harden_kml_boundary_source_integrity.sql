-- Require the uploaded original KML object to exist before registering a boundary version.
-- Resolve PostGIS from its installed extension schema (production uses `extensions`,
-- while the reconstructed local baseline uses `public`). Keep this hardening
-- definition schema-portable rather than pinning it to either environment.

-- KML RPCs need to compile on both layouts: the reconstructed baseline installs
-- PostGIS in public, while the deployed project may install it in extensions.
-- Resolve the geometry type using the extension's actual namespace rather than
-- assuming a fixed schema, and invoke PostGIS functions through the same schema.
do $migration$
declare
  v_postgis_schema text;
begin
  select n.nspname into v_postgis_schema
  from pg_catalog.pg_extension e
  join pg_catalog.pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'postgis';

  if v_postgis_schema is null then
    raise exception 'PostGIS extension is not installed';
  end if;

  execute format(
    $ddl$
    create or replace function public.create_field_boundary_version_from_kml(
      p_field_id uuid,
      p_geojson jsonb,
      p_source_reference text,
      p_source_file_path text,
      p_source_file_sha256 text,
      p_file_size_bytes bigint,
      p_source_mime_type text
    )
    returns table (
      id uuid,
      version_no integer,
      measured_area numeric,
      area_unit text,
      source_reference text
    )
    language plpgsql
    security invoker
    set search_path = ''
    as $function$
    declare
      v_company_id uuid;
      v_geom %1$I.geometry;
      v_area numeric;
      v_version integer;
    begin
      if p_geojson is null or jsonb_typeof(p_geojson) <> 'object' then
        raise exception 'A valid GeoJSON geometry is required';
      end if;

      if coalesce(trim(p_source_reference), '') = ''
         or coalesce(trim(p_source_file_path), '') = '' then
        raise exception 'KML filename and stored file path are required';
      end if;

      if p_file_size_bytes is null or p_file_size_bytes <= 0 or p_file_size_bytes > 10485760 then
        raise exception 'KML file size must be between 1 byte and 10 MB';
      end if;

      if p_source_file_sha256 is null or p_source_file_sha256 !~ '^[0-9a-f]{64}$' then
        raise exception 'A valid SHA-256 file hash is required';
      end if;

      select f.company_id into v_company_id
      from public.fields f
      where f.id = p_field_id;

      if v_company_id is null then
        raise exception 'Field not found';
      end if;

      if not private.has_company_role(
        v_company_id,
        array['company_admin','seed_production_manager','state_head','district_manager']
      ) then
        raise exception 'You do not have permission to upload a field boundary';
      end if;

      if split_part(p_source_file_path, '/', 1) <> v_company_id::text
         or split_part(p_source_file_path, '/', 2) <> p_field_id::text then
        raise exception 'Stored KML path does not match the selected company and field';
      end if;

      if not exists (
        select 1 from storage.objects o
        where o.bucket_id = 'field-boundary-kml'
          and o.name = p_source_file_path
      ) then
        raise exception 'The original KML file is not present in private Storage';
      end if;

      v_geom := %1$I.st_force2d(
        %1$I.st_setsrid(
          %1$I.st_geomfromgeojson(p_geojson::text),
          4326
        )
      );

      if %1$I.st_geometrytype(v_geom) not in ('ST_Polygon','ST_MultiPolygon') then
        raise exception 'KML must contain a Polygon or MultiPolygon boundary';
      end if;

      if %1$I.st_isempty(v_geom) or not %1$I.st_isvalid(v_geom) then
        raise exception 'KML polygon is empty or invalid: %%', %1$I.st_isvalidreason(v_geom);
      end if;

      if %1$I.st_xmin(%1$I.st_envelope(v_geom)) < -180
         or %1$I.st_xmax(%1$I.st_envelope(v_geom)) > 180
         or %1$I.st_ymin(%1$I.st_envelope(v_geom)) < -90
         or %1$I.st_ymax(%1$I.st_envelope(v_geom)) > 90 then
        raise exception 'KML coordinates are outside longitude/latitude bounds';
      end if;

      v_area := %1$I.st_area(v_geom::%1$I.geography) / 10000.0;

      if v_area <= 0 then
        raise exception 'KML boundary has no measurable area';
      end if;

      perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_field_id::text, 0));

      select coalesce(max(bv.version_no), 0) + 1 into v_version
      from public.field_boundary_versions bv
      where bv.company_id = v_company_id
        and bv.field_id = p_field_id;

      return query
      insert into public.field_boundary_versions (
        company_id, field_id, version_no, boundary, measured_area, area_unit,
        measurement_method, measured_by, measured_at, source_reference,
        source_file_path, source_file_sha256, source_file_size_bytes, source_mime_type
      )
      values (
        v_company_id, p_field_id, v_version, v_geom, v_area, 'hectare',
        'imported', (select auth.uid()), pg_catalog.now(), left(p_source_reference,255),
        p_source_file_path, p_source_file_sha256, p_file_size_bytes,
        left(coalesce(p_source_mime_type,'application/vnd.google-earth.kml+xml'),128)
      )
      returning
        field_boundary_versions.id,
        field_boundary_versions.version_no,
        field_boundary_versions.measured_area,
        field_boundary_versions.area_unit,
        field_boundary_versions.source_reference;
    end;
    $function$;
    $ddl$,
    v_postgis_schema
  );
end;
$migration$;

revoke all on function public.create_field_boundary_version_from_kml(uuid,jsonb,text,text,text,bigint,text) from public, anon;
grant execute on function public.create_field_boundary_version_from_kml(uuid,jsonb,text,text,text,bigint,text) to authenticated;
