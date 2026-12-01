-- ANVORA data governance: preserve KML source objects and record submitter acceptance.
-- Remove authenticated-client mutation policies from the private evidence bucket.
-- Supabase project owners/service-role operators remain privileged infrastructure
-- administrators and are outside the client RLS boundary.

drop policy if exists single_audit_admin_delete_evidence on storage.objects;
drop policy if exists single_audit_admin_update_evidence on storage.objects;

-- Submitter acceptance is included in the existing append-only KML registration
-- audit event (terms_acceptance), linked to the registered source-file SHA-256.
