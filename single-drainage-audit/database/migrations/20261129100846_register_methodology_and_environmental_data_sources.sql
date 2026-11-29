
create table public.audit_source_registry (
  id uuid primary key default gen_random_uuid(),
  source_family text not null check (source_family in ('SATELLITE','RAINFALL','ADMIN_BOUNDARIES','FIELD_RECORD','OTHER')),
  provider text not null,
  dataset_name text not null,
  dataset_version text,
  source_url text not null,
  licence_name text,
  licence_url text,
  spatial_resolution text,
  temporal_resolution text,
  intended_use text not null,
  attribution_text text,
  limitations text,
  status text not null default 'REVIEWED_REFERENCE'
    check (status in ('REVIEWED_REFERENCE','APPROVED_FOR_USE','SUSPENDED','RETIRED')),
  recorded_by uuid not null default auth.uid(),
  recorded_at timestamptz not null default now(),
  unique(provider, dataset_name, dataset_version)
);

alter table public.audit_source_registry enable row level security;
grant select, insert, update, delete on public.audit_source_registry to authenticated;
revoke all on public.audit_source_registry from anon, public;
create policy audit_source_registry_single_admin_all on public.audit_source_registry for all to authenticated
using (audit_private.is_authorized_admin()) with check (audit_private.is_authorized_admin());

create trigger audit_source_registry_immutable before update or delete on public.audit_source_registry
for each row execute function audit_private.reject_immutable_mutation();

insert into public.audit_methodology_refs
  (methodology_id, methodology_version, program_name, program_version, source_url, status, applicability_note, recorded_by)
values
  ('VM0051','1.1','Verra VCS','5.0','https://verra.org/methodologies/vm0051-improved-management-in-rice-production-systems-v1-1/','REFERENCE_ONLY',
   'Primary rice-system methodology reference. Applicability to a specific project and monitoring period must be confirmed from the project description, monitoring plan and Verra transition provisions. This software is not approved by Verra.',
   '3ea28d32-2c4c-4a95-8918-d80c71b0234a'),
  ('VCS Standard','5.0','Verra VCS','5.0','https://verra.org/programs/verified-carbon-standard/vcs-program-details/','REFERENCE_ONLY',
   'Current VCS program document reference. Effective-date applicability depends on project and request circumstances.',
   '3ea28d32-2c4c-4a95-8918-d80c71b0234a'),
  ('VCS Standard','4.7','Verra VCS','4.7','https://verra.org/programs/verified-carbon-standard/vcs-program-details/','REFERENCE_ONLY',
   'Legacy program version retained for transition checks; applicability must be verified for the specific project.',
   '3ea28d32-2c4c-4a95-8918-d80c71b0234a')
on conflict do nothing;

insert into public.audit_source_registry
  (source_family,provider,dataset_name,dataset_version,source_url,licence_name,licence_url,spatial_resolution,temporal_resolution,intended_use,attribution_text,limitations,status,recorded_by)
values
  ('SATELLITE','Copernicus Data Space','Sentinel-1 GRD','IW dual-pol',
   'https://dataspace.copernicus.eu/','Copernicus Sentinel Data Terms','https://dataspace.copernicus.eu/terms-and-conditions',
   'IW GRD HR nominal resolution approx. 20 x 22 m; pixel spacing approx. 10 x 10 m','Acquisition-based',
   'Radar backscatter time series and surface-water/vegetation-context screening',
   'Contains modified Copernicus Sentinel data [year].',
   'Effective resolution is coarser than pixel spacing; small fields have mixed-pixel risk. Provider processing and orbit metadata must be retained.',
   'REVIEWED_REFERENCE','3ea28d32-2c4c-4a95-8918-d80c71b0234a'),
  ('SATELLITE','Copernicus Data Space','Sentinel-2 L2A','MSI surface reflectance',
   'https://dataspace.copernicus.eu/','Copernicus Sentinel Data Terms','https://dataspace.copernicus.eu/terms-and-conditions',
   '10/20/60 m bands and SCL products','Acquisition-based; interval composites separately labelled',
   'Vegetation, moisture and surface-water index context',
   'Contains modified Copernicus Sentinel data [year].',
   'Cloud/shadow masking and valid field-pixel coverage are required; scene cloud percentage is not field-level quality.',
   'REVIEWED_REFERENCE','3ea28d32-2c4c-4a95-8918-d80c71b0234a'),
  ('RAINFALL','UC Santa Barbara Climate Hazards Center','CHIRPS v3','Final',
   'https://www.chc.ucsb.edu/data/chirps3','CC BY 4.0','https://creativecommons.org/licenses/by/4.0/',
   '0.05 degree grid','Daily gridded estimates; final product updated monthly',
   'Historical rainfall context, not field-scale rain measurement',
   'Funk et al. (2026), CHIRPS v3, Scientific Data 13, 718; DOI: 10.1038/s41597-026-07096-4.',
   'Grid cell is coarse relative to small paddy fields; station blending and product latency must be retained in provenance.',
   'REVIEWED_REFERENCE','3ea28d32-2c4c-4a95-8918-d80c71b0234a'),
  ('RAINFALL','NASA GPM','IMERG Final','Final Run',
   'https://gpm.nasa.gov/data/imerg','NASA Earthdata data-use terms','https://www.earthdata.nasa.gov/engage/open-data-services-and-software/data-and-information-policy',
   '0.1 degree grid','30-minute input product; final research run has latency',
   'Independent rainfall context comparison',
   'NASA GPM IMERG Final Run; cite product version and access date.',
   'Grid cell is coarse relative to small paddy fields; not field-gauge validation.',
   'REVIEWED_REFERENCE','3ea28d32-2c4c-4a95-8918-d80c71b0234a')
on conflict do nothing;
