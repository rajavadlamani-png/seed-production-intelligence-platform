-- Retain normalized Sentinel-2 interval statistics beside the immutable raw provider response.
-- Existing rows remain valid; reports can normalize their retained raw response when this column is NULL.
alter table public.drainage_audit_runs
  add column if not exists sentinel2_observations jsonb;

comment on column public.drainage_audit_runs.sentinel2_observations is
  'Versioned, server-normalized Sentinel-2 P5D interval statistics derived from the retained raw provider response. Includes NDVI, NDMI, NDRE, EVI and SAVI statistics; immutable with the parent audit snapshot.';

