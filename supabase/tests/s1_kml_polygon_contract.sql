-- Contract test for full-KML Sentinel-1 extraction.
-- This test verifies the polygon-footprint sentinel and the resolver's
-- fail-closed behaviour without requiring field-boundary fixture data.

do $$
declare
  v_constraint text;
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

  begin
    perform public.resolve_s1_kml_boundary_for_beta_field('00000000-0000-0000-0000-000000000001'::uuid);
    raise exception 'Expected missing Beta field record to fail closed.';
  exception
    when others then
      if sqlerrm not like 'Beta field record not found.%' then
        raise;
      end if;
  end;
end;
$$;
