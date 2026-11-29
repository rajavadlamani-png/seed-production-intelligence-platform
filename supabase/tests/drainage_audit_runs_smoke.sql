-- Contract test for the immutable dual-sensor drainage audit evidence store.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname='drainage_audit_runs' AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'drainage_audit_runs must have RLS enabled';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='drainage_audit_runs'
      AND policyname='drainage_audit_runs_member_select' AND cmd='SELECT'
  ) THEN
    RAISE EXCEPTION 'Tenant-scoped SELECT policy is missing';
  END IF;
  IF NOT has_table_privilege('authenticated','public.drainage_audit_runs','SELECT') THEN
    RAISE EXCEPTION 'Authenticated tenant users must be able to read audit evidence';
  END IF;
  IF has_table_privilege('authenticated','public.drainage_audit_runs','INSERT')
     OR has_table_privilege('authenticated','public.drainage_audit_runs','UPDATE')
     OR has_table_privilege('authenticated','public.drainage_audit_runs','DELETE') THEN
    RAISE EXCEPTION 'Authenticated users must not write or delete evidence snapshots';
  END IF;
  IF NOT has_table_privilege('service_role','public.drainage_audit_runs','INSERT') THEN
    RAISE EXCEPTION 'The trusted Edge Function must be able to insert evidence snapshots';
  END IF;
  IF has_table_privilege('service_role','public.drainage_audit_runs','UPDATE')
     OR has_table_privilege('service_role','public.drainage_audit_runs','DELETE')
     OR has_table_privilege('service_role','public.drainage_audit_runs','TRUNCATE') THEN
    RAISE EXCEPTION 'The audit service role must not update, delete or truncate evidence snapshots';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname='drainage_audit_runs_append_only' AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Append-only trigger is missing';
  END IF;
END $$;
