-- Contract tests for full-KML Sentinel-1 extraction.
-- Synthetic test fixtures only; the transaction is rolled back at the end.

begin;
set local search_path = public, extensions;

do $$
declare
  v_constraint text;
  v_result jsonb;
  v_error text;
begin
  select pg_get_constraintdef(c.oid)
    into v_constraint
  from pg_constraint c
  where c.conrelid = 'public.s1_backscatter_observations'::regclass
    and c.conname = 's1_backscatter_observations_buffer_m_check';

  if v_constraint is null or position('buffer_m >= 0' in v_constraint) = 0 then
    raise exception 'Sentinel-1 observations must allow buffer_m = 0 for full KML polygon extraction.';
  end if;

  if to_regprocedure('public.resolve_s1_kml_boundary_for_beta_field(uuid)') is null then
    raise exception 'Full-KML boundary resolver function is missing.';
  end if;
end;
$$;

insert into auth.users(id)
values ('30000000-0000-0000-0000-000000000001')
on conflict do nothing;

insert into public.companies(id, name, slug)
values ('30000000-0000-0000-0000-000000000010', 'KML Contract Test', 'kml-contract-test')
on conflict do nothing;

insert into public.seasons(id, company_id, name)
values ('30000000-0000-0000-0000-000000000011', '30000000-0000-0000-0000-000000000010', 'KML Contract Test Season')
on conflict do nothing;

insert into public.growers(id, company_id, full_name)
values ('30000000-0000-0000-0000-000000000012', '30000000-0000-0000-0000-000000000010', 'Synthetic KML Contract Grower')
on conflict do nothing;

insert into public.fields(id, company_id, season_id, grower_id, field_code)
values (
  '30000000-0000-0000-0000-000000000013',
  '30000000-0000-0000-0000-000000000010',
  '30000000-0000-0000-0000-000000000011',
  '30000000-0000-0000-0000-000000000012',
  'KML-CONTRACT-FIELD-01'
)
on conflict do nothing;

insert into public.beta_field_records(
  id, company_id, season_key, field_no, record_data, created_by, updated_by
)
values (
  '30000000-0000-0000-0000-000000000014',
  '30000000-0000-0000-0000-000000000010',
  'KML Contract Test Season',
  'KML-CONTRACT-01',
  jsonb_build_object(
    'boundaryPoints',
    jsonb_build_array(
      jsonb_build_object('lat', 20.0000000000, 'lon', 80.0000000000),
      jsonb_build_object('lat', 20.0000000000, 'lon', 80.0001000001),
      jsonb_build_object('lat', 20.0001000000, 'lon', 80.0001000001),
      jsonb_build_object('lat', 20.0001000000, 'lon', 80.0000000000),
      jsonb_build_object('lat', 20.0000000000, 'lon', 80.0000000000)
    )
  ),
  '30000000-0000-0000-0000-000000000001',
  '30000000-0000-0000-0000-000000000001'
)
on conflict do nothing;

-- Use the production-shaped table created by the migrations above.
-- The contract fixture adds only synthetic rows inside this rollback-only transaction.
insert into public.field_boundary_versions(
  id, company_id, field_id, version_no, source_reference,
  boundary, area_unit, measurement_method
)
values (
  '30000000-0000-0000-0000-000000000015',
  '30000000-0000-0000-0000-000000000010',
  '30000000-0000-0000-0000-000000000013',
  1,
  'KML_CONTRACT_TEST.kml',
  st_geomfromtext(
    'MULTIPOLYGON(((80 20,80.0001 20,80.0001 20.0001,80 20.0001,80 20)))',
    4326
  ),
  'hectare',
  'imported'
);

do $$
declare
  v_result jsonb;
  v_error text;
begin
  v_result := public.resolve_s1_kml_boundary_for_beta_field(
    '30000000-0000-0000-0000-000000000014'
  );

  if v_result ->> 'boundary_version_id' <> '30000000-0000-0000-0000-000000000015' then
    raise exception 'Resolver returned an unexpected KML boundary version.';
  end if;

  if v_result ->> 'source_reference' <> 'KML_CONTRACT_TEST.kml' then
    raise exception 'Resolver did not return the imported KML source reference.';
  end if;

  if v_result -> 'geometry_geojson' ->> 'type' <> 'MultiPolygon' then
    raise exception 'Resolver did not return the complete MultiPolygon geometry.';
  end if;

  -- The full-polygon footprint sentinel must be accepted by the observation table.
  insert into public.s1_backscatter_observations(
    company_id, field_record_id, field_no, acquisition_id, acquired_at,
    relative_orbit, orbit_direction, vv_db, vh_db, vv_minus_vh_db,
    pixel_count, buffer_m, center_lat, center_lon, center_method,
    processing_version, source_metadata
  ) values (
    '30000000-0000-0000-0000-000000000010',
    '30000000-0000-0000-0000-000000000014',
    'KML-CONTRACT-01',
    'KML-CONTRACT-ACQ-01',
    '2026-11-29T00:00:00Z',
    44, 'DESCENDING', -10, -20, 10, 1, 0, 20.00005, 80.00005,
    'KML polygon point-on-surface (reference only)',
    'S1-GRD-GAMMA0-TERRAIN-MEDIAN-KML-POLYGON-1.0',
    '{}'::jsonb
  );

  -- A duplicate matching boundary must fail closed rather than choosing one.
  insert into public.field_boundary_versions(
    id, company_id, field_id, version_no, source_reference,
    boundary, area_unit, measurement_method
  )
  values (
    '30000000-0000-0000-0000-000000000016',
    '30000000-0000-0000-0000-000000000010',
    '30000000-0000-0000-0000-000000000013',
    2,
    'KML_CONTRACT_DUPLICATE.kml',
    st_geomfromtext(
      'MULTIPOLYGON(((80 20,80.0001 20,80.0001 20.0001,80 20.0001,80 20)))',
      4326
    ),
    'hectare',
    'imported'
  );

  begin
    perform public.resolve_s1_kml_boundary_for_beta_field(
      '30000000-0000-0000-0000-000000000014'
    );
    raise exception 'Expected duplicate KML matches to stop extraction.';
  exception
    when others then
      get stacked diagnostics v_error = message_text;
      if v_error not like 'Expected exactly one valid imported KML boundary%' then
        raise;
      end if;
  end;

  -- Missing field records must also stop without a centroid/circle fallback.
  begin
    perform public.resolve_s1_kml_boundary_for_beta_field(
      '30000000-0000-0000-0000-000000000099'
    );
    raise exception 'Expected missing Beta field record to stop extraction.';
  exception
    when others then
      get stacked diagnostics v_error = message_text;
      if v_error <> 'Beta field record not found.' then
        raise;
      end if;
  end;
end;
$$;

rollback;
