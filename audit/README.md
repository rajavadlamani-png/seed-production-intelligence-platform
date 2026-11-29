# Single Drainage Audit — /audit

This is the isolated static intake interface for the Single Drainage Audit Workbench.

## Current release boundary

This page provides administrator sign-in, project reference registration, original KML intake, browser-side SHA-256, geometry preview, and private evidence registration.

It is **not yet an operational satellite audit or carbon-credit verification product**. Sentinel-1/Sentinel-2 extraction, acquisition-level validation, calibrated screening, and auditor report generation remain pending. No result from this page should be described as proof of drainage, soil dryness, methodology compliance, or credit eligibility.

## Backend

The page uses the dedicated Single Drainage Audit Supabase project (sixohrerrhocotvlnzaq) with a publishable key. It contains no service-role key. Database and Storage access remain subject to authenticated administrator authorization and RLS.

## Data handling

- Do not upload live farmer or project evidence until the owner confirms the field references and the intake workflow.
- Only original KML files are accepted in this intake release; KMZ is not supported.
- Location is explicitly marked UNABLE TO VERIFY until an approved administrative-boundary source is configured.
- The browser geometry area is approximate; PostGIS geometry validation/area is authoritative in the database.
