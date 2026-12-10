alter table public.audit_rainfall
  add column period_start date,
  add column period_end date,
  add column temporal_support text not null default 'DAILY'
    check (temporal_support in ('DAILY','PENTAD','DEKAD','MONTHLY','OTHER')),
  add column daily_disaggregation_method text,
  add column source_product_type text;

alter table public.audit_rainfall
  add constraint audit_rainfall_period_order_check
  check (period_end is null or period_start is null or period_end >= period_start);

insert into public.audit_source_registry
  (source_family,provider,dataset_name,dataset_version,source_url,licence_name,licence_url,
   spatial_resolution,temporal_resolution,intended_use,attribution_text,limitations,status,recorded_by)
values
  ('RAINFALL','UC Santa Barbara Climate Hazards Center','CHIRPS v3 Final — temporal semantics clarified','3.0-final-r2',
   'https://www.chc.ucsb.edu/data/chirps3','CC BY 4.0','https://creativecommons.org/licenses/by/4.0/',
   '0.05 degree grid',
   'Fundamentally pentad and monthly; daily rnl is disaggregated using ERA5 daily ratios and daily sat using IMERG Late V07 ratios',
   'Primary rainfall context; use pentad totals as the core temporal evidence and daily files only as labelled derived context',
   'Funk et al. (2026), The Climate Hazards Center Infrared Precipitation with Stations, Version 3, Scientific Data 13, 718, DOI 10.1038/s41597-026-07096-4. CHIRPS3 is CC BY 4.0.',
   'Daily date labels are assigned during disaggregation and do not represent uniform local-day observation windows across source stations. CHIRPS is a gridded areal estimate, not a field rain gauge. Daily rnl/sat values are derived, not independent daily station observations.',
   'REVIEWED_REFERENCE','3ea28d32-2c4c-4a95-8918-d80c71b0234a')
on conflict do nothing;
