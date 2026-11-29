alter table public.audit_exports
  add column package_type text not null default 'REPORT_ONLY'
    check (package_type in ('REPORT_ONLY','AUDITOR_EVIDENCE_BUNDLE')),
  add column report_reference text,
  add column manifest_json jsonb not null default '{}'::jsonb,
  add column manifest_sha256 text check (manifest_sha256 is null or manifest_sha256 ~ '^[0-9a-f]{64}$'),
  add column data_sha256 text check (data_sha256 is null or data_sha256 ~ '^[0-9a-f]{64}$'),
  add column config_sha256 text check (config_sha256 is null or config_sha256 ~ '^[0-9a-f]{64}$'),
  add column model_id uuid references public.audit_model_registry(id),
  add column review_access_mode text not null default 'OFFLINE_PACKAGE'
    check (review_access_mode in ('OFFLINE_PACKAGE','READ_ONLY_PORTAL')),
  add column licence_note text;
