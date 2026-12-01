-- ANVORA data governance: preserve KML source objects and record submitter acceptance.
-- This migration blocks client-side replacement/deletion of original evidence objects.
-- Supabase project owners/service-role operators remain privileged infrastructure
-- administrators and are outside the client RLS boundary.

drop policy if exists single_audit_admin_delete_evidence on storage.objects;
drop policy if exists single_audit_admin_update_evidence on storage.objects;

comment on table public.audit_boundaries is
  'Append-only registered KML boundary records. Source geometry, hash and provenance are protected by audit_private.reject_immutable_mutation().';
comment on table public.audit_event_log is
  'Append-only audit log. Includes versioned submitter acceptance records for KML data governance terms.';
comment on column public.audit_event_log.details is
  'Structured event details. KML_BOUNDARY_REGISTERED events include policy version, acceptance timestamp, authenticated submitter identity and source SHA-256.';

-- The existing immutable event log records acceptance alongside successful KML
-- registration so the acceptance is tied to the registered source-file hash.
