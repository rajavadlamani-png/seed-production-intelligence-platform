export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      audit_annotations: {
        Row: {
          annotation_type: string
          created_at: string
          created_by: string
          description: string
          field_id: string
          id: string
          occurred_at: string
          reported_by: string | null
          source_document_path: string | null
          source_sha256: string | null
        }
        Insert: {
          annotation_type: string
          created_at?: string
          created_by?: string
          description: string
          field_id: string
          id?: string
          occurred_at: string
          reported_by?: string | null
          source_document_path?: string | null
          source_sha256?: string | null
        }
        Update: {
          annotation_type?: string
          created_at?: string
          created_by?: string
          description?: string
          field_id?: string
          id?: string
          occurred_at?: string
          reported_by?: string | null
          source_document_path?: string | null
          source_sha256?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_annotations_field_id_fkey"
            columns: ["field_id"]
            isOneToOne: false
            referencedRelation: "audit_fields"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_boundaries: {
        Row: {
          area_m2: number | null
          field_id: string
          geom: unknown
          geometry_bbox: number[]
          geometry_geojson: Json
          geometry_validation: Json
          id: string
          original_filename: string
          source_sha256: string
          storage_path: string
          supersedes_boundary_id: string | null
          uploaded_at: string
          uploaded_by: string
          version_no: number
          vertex_count: number | null
        }
        Insert: {
          area_m2?: number | null
          field_id: string
          geom?: unknown
          geometry_bbox: number[]
          geometry_geojson: Json
          geometry_validation?: Json
          id?: string
          original_filename: string
          source_sha256: string
          storage_path: string
          supersedes_boundary_id?: string | null
          uploaded_at?: string
          uploaded_by?: string
          version_no: number
          vertex_count?: number | null
        }
        Update: {
          area_m2?: number | null
          field_id?: string
          geom?: unknown
          geometry_bbox?: number[]
          geometry_geojson?: Json
          geometry_validation?: Json
          id?: string
          original_filename?: string
          source_sha256?: string
          storage_path?: string
          supersedes_boundary_id?: string | null
          uploaded_at?: string
          uploaded_by?: string
          version_no?: number
          vertex_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_boundaries_field_id_fkey"
            columns: ["field_id"]
            isOneToOne: false
            referencedRelation: "audit_fields"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_boundaries_supersedes_boundary_id_fkey"
            columns: ["supersedes_boundary_id"]
            isOneToOne: false
            referencedRelation: "audit_boundaries"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_configs: {
        Row: {
          config_json: Json
          config_name: string
          config_sha256: string
          config_version: string
          frozen_at: string
          frozen_by: string
          id: string
          rationale: string
          status: string
        }
        Insert: {
          config_json: Json
          config_name: string
          config_sha256: string
          config_version: string
          frozen_at?: string
          frozen_by?: string
          id?: string
          rationale: string
          status?: string
        }
        Update: {
          config_json?: Json
          config_name?: string
          config_sha256?: string
          config_version?: string
          frozen_at?: string
          frozen_by?: string
          id?: string
          rationale?: string
          status?: string
        }
        Relationships: []
      }
      audit_event_log: {
        Row: {
          actor_id: string | null
          details: Json
          entity_id: string | null
          entity_type: string
          event_type: string
          id: number
          occurred_at: string
        }
        Insert: {
          actor_id?: string | null
          details?: Json
          entity_id?: string | null
          entity_type: string
          event_type: string
          id?: never
          occurred_at?: string
        }
        Update: {
          actor_id?: string | null
          details?: Json
          entity_id?: string | null
          entity_type?: string
          event_type?: string
          id?: never
          occurred_at?: string
        }
        Relationships: []
      }
      audit_exports: {
        Row: {
          app_version: string
          client_ip_masked: string | null
          config_sha256: string | null
          data_sha256: string | null
          exported_at: string
          exported_by: string
          file_sha256: string
          format: string
          id: string
          ip_geolocation: Json | null
          ip_geolocation_source: string | null
          licence_note: string | null
          manifest_json: Json
          manifest_sha256: string | null
          metadata: Json
          model_id: string | null
          package_type: string
          privacy_notice_version: string | null
          report_reference: string | null
          review_access_mode: string
          run_id: string
          storage_path: string
        }
        Insert: {
          app_version: string
          client_ip_masked?: string | null
          config_sha256?: string | null
          data_sha256?: string | null
          exported_at?: string
          exported_by?: string
          file_sha256: string
          format: string
          id?: string
          ip_geolocation?: Json | null
          ip_geolocation_source?: string | null
          licence_note?: string | null
          manifest_json?: Json
          manifest_sha256?: string | null
          metadata?: Json
          model_id?: string | null
          package_type?: string
          privacy_notice_version?: string | null
          report_reference?: string | null
          review_access_mode?: string
          run_id: string
          storage_path: string
        }
        Update: {
          app_version?: string
          client_ip_masked?: string | null
          config_sha256?: string | null
          data_sha256?: string | null
          exported_at?: string
          exported_by?: string
          file_sha256?: string
          format?: string
          id?: string
          ip_geolocation?: Json | null
          ip_geolocation_source?: string | null
          licence_note?: string | null
          manifest_json?: Json
          manifest_sha256?: string | null
          metadata?: Json
          model_id?: string | null
          package_type?: string
          privacy_notice_version?: string | null
          report_reference?: string | null
          review_access_mode?: string
          run_id?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_exports_model_id_fkey"
            columns: ["model_id"]
            isOneToOne: false
            referencedRelation: "audit_model_registry"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_exports_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "audit_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_fields: {
        Row: {
          country: string
          created_at: string
          created_by: string
          crop: string
          district: string | null
          field_code: string
          id: string
          is_synthetic: boolean
          location_source: string | null
          location_verified_status: string
          notes: string | null
          project_id: string | null
          state: string | null
          updated_at: string
          village: string | null
        }
        Insert: {
          country?: string
          created_at?: string
          created_by?: string
          crop?: string
          district?: string | null
          field_code: string
          id?: string
          is_synthetic?: boolean
          location_source?: string | null
          location_verified_status?: string
          notes?: string | null
          project_id?: string | null
          state?: string | null
          updated_at?: string
          village?: string | null
        }
        Update: {
          country?: string
          created_at?: string
          created_by?: string
          crop?: string
          district?: string | null
          field_code?: string
          id?: string
          is_synthetic?: boolean
          location_source?: string | null
          location_verified_status?: string
          notes?: string | null
          project_id?: string | null
          state?: string | null
          updated_at?: string
          village?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_fields_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "audit_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_findings: {
        Row: {
          config_sha256: string
          created_at: string
          dry_observation_count: number
          evidence_streams: Json
          explanation: string
          finding_grade: string
          first_dry_compatible_at: string | null
          following_wet_at: string | null
          id: string
          last_dry_compatible_at: string | null
          maximum_possible_days: number | null
          minimum_observed_days: number | null
          preceding_wet_at: string | null
          probability_at_least_one_observation: number | null
          probability_at_least_two_observations: number | null
          quality_flags: Json
          run_id: string
          sequence_no: number
          sequence_status: string
        }
        Insert: {
          config_sha256: string
          created_at?: string
          dry_observation_count?: number
          evidence_streams?: Json
          explanation: string
          finding_grade: string
          first_dry_compatible_at?: string | null
          following_wet_at?: string | null
          id?: string
          last_dry_compatible_at?: string | null
          maximum_possible_days?: number | null
          minimum_observed_days?: number | null
          preceding_wet_at?: string | null
          probability_at_least_one_observation?: number | null
          probability_at_least_two_observations?: number | null
          quality_flags?: Json
          run_id: string
          sequence_no: number
          sequence_status: string
        }
        Update: {
          config_sha256?: string
          created_at?: string
          dry_observation_count?: number
          evidence_streams?: Json
          explanation?: string
          finding_grade?: string
          first_dry_compatible_at?: string | null
          following_wet_at?: string | null
          id?: string
          last_dry_compatible_at?: string | null
          maximum_possible_days?: number | null
          minimum_observed_days?: number | null
          preceding_wet_at?: string | null
          probability_at_least_one_observation?: number | null
          probability_at_least_two_observations?: number | null
          quality_flags?: Json
          run_id?: string
          sequence_no?: number
          sequence_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_findings_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "audit_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_location_checks: {
        Row: {
          boundary_id: string
          checked_at: string
          details: Json
          distance_from_stored_district_km: number | null
          field_id: string
          id: string
          overridden_at: string | null
          overridden_by: string | null
          override_reason: string | null
          point_latitude: number
          point_longitude: number
          resolved_district: string | null
          resolved_state: string | null
          resolved_village: string | null
          source_data_sha256: string | null
          source_data_version: string | null
          source_registry_id: string | null
          status: string
          stored_district: string | null
          stored_state: string | null
          stored_village: string | null
        }
        Insert: {
          boundary_id: string
          checked_at?: string
          details?: Json
          distance_from_stored_district_km?: number | null
          field_id: string
          id?: string
          overridden_at?: string | null
          overridden_by?: string | null
          override_reason?: string | null
          point_latitude: number
          point_longitude: number
          resolved_district?: string | null
          resolved_state?: string | null
          resolved_village?: string | null
          source_data_sha256?: string | null
          source_data_version?: string | null
          source_registry_id?: string | null
          status: string
          stored_district?: string | null
          stored_state?: string | null
          stored_village?: string | null
        }
        Update: {
          boundary_id?: string
          checked_at?: string
          details?: Json
          distance_from_stored_district_km?: number | null
          field_id?: string
          id?: string
          overridden_at?: string | null
          overridden_by?: string | null
          override_reason?: string | null
          point_latitude?: number
          point_longitude?: number
          resolved_district?: string | null
          resolved_state?: string | null
          resolved_village?: string | null
          source_data_sha256?: string | null
          source_data_version?: string | null
          source_registry_id?: string | null
          status?: string
          stored_district?: string | null
          stored_state?: string | null
          stored_village?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_location_checks_boundary_id_fkey"
            columns: ["boundary_id"]
            isOneToOne: false
            referencedRelation: "audit_boundaries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_location_checks_field_id_fkey"
            columns: ["field_id"]
            isOneToOne: false
            referencedRelation: "audit_fields"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_location_checks_source_registry_id_fkey"
            columns: ["source_registry_id"]
            isOneToOne: false
            referencedRelation: "audit_source_registry"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_methodology_refs: {
        Row: {
          applicability_note: string | null
          id: string
          methodology_id: string
          methodology_version: string
          program_name: string
          program_version: string | null
          recorded_at: string
          recorded_by: string
          source_document_sha256: string | null
          source_url: string | null
          status: string
        }
        Insert: {
          applicability_note?: string | null
          id?: string
          methodology_id: string
          methodology_version: string
          program_name?: string
          program_version?: string | null
          recorded_at?: string
          recorded_by?: string
          source_document_sha256?: string | null
          source_url?: string | null
          status?: string
        }
        Update: {
          applicability_note?: string | null
          id?: string
          methodology_id?: string
          methodology_version?: string
          program_name?: string
          program_version?: string | null
          recorded_at?: string
          recorded_by?: string
          source_document_sha256?: string | null
          source_url?: string | null
          status?: string
        }
        Relationships: []
      }
      audit_model_registry: {
        Row: {
          algorithm_description: string
          created_at: string
          created_by: string
          feature_relevance: Json
          feature_set: Json
          id: string
          intended_use: string
          limitations: Json
          model_artifact_sha256: string | null
          model_key: string
          model_type: string
          model_version: string
          prohibited_uses: Json
          source_code_sha256: string | null
          status: string
          training_data_description: string | null
          validation_dataset_sha256: string | null
          validation_metrics: Json
          validation_protocol: string
        }
        Insert: {
          algorithm_description: string
          created_at?: string
          created_by?: string
          feature_relevance?: Json
          feature_set?: Json
          id?: string
          intended_use: string
          limitations?: Json
          model_artifact_sha256?: string | null
          model_key: string
          model_type: string
          model_version: string
          prohibited_uses?: Json
          source_code_sha256?: string | null
          status: string
          training_data_description?: string | null
          validation_dataset_sha256?: string | null
          validation_metrics?: Json
          validation_protocol: string
        }
        Update: {
          algorithm_description?: string
          created_at?: string
          created_by?: string
          feature_relevance?: Json
          feature_set?: Json
          id?: string
          intended_use?: string
          limitations?: Json
          model_artifact_sha256?: string | null
          model_key?: string
          model_type?: string
          model_version?: string
          prohibited_uses?: Json
          source_code_sha256?: string | null
          status?: string
          training_data_description?: string | null
          validation_dataset_sha256?: string | null
          validation_metrics?: Json
          validation_protocol?: string
        }
        Relationships: []
      }
      audit_model_validation_runs: {
        Row: {
          accuracy: number | null
          confusion_matrix: Json | null
          evaluated_at: string
          false_negative_rate: number | null
          false_positive_rate: number | null
          id: string
          independent_reviewer: string | null
          limitations: string
          metrics: Json
          model_id: string
          reference_standard: string
          result_status: string
          sample_count: number
          split_method: string
          validation_dataset_name: string
          validation_dataset_sha256: string
          validation_report_sha256: string | null
        }
        Insert: {
          accuracy?: number | null
          confusion_matrix?: Json | null
          evaluated_at?: string
          false_negative_rate?: number | null
          false_positive_rate?: number | null
          id?: string
          independent_reviewer?: string | null
          limitations: string
          metrics?: Json
          model_id: string
          reference_standard: string
          result_status: string
          sample_count: number
          split_method: string
          validation_dataset_name: string
          validation_dataset_sha256: string
          validation_report_sha256?: string | null
        }
        Update: {
          accuracy?: number | null
          confusion_matrix?: Json | null
          evaluated_at?: string
          false_negative_rate?: number | null
          false_positive_rate?: number | null
          id?: string
          independent_reviewer?: string | null
          limitations?: string
          metrics?: Json
          model_id?: string
          reference_standard?: string
          result_status?: string
          sample_count?: number
          split_method?: string
          validation_dataset_name?: string
          validation_dataset_sha256?: string
          validation_report_sha256?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_model_validation_runs_model_id_fkey"
            columns: ["model_id"]
            isOneToOne: false
            referencedRelation: "audit_model_registry"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_observations: {
        Row: {
          acquired_at: string | null
          acquisition_key: string
          aggregation_end: string | null
          aggregation_start: string | null
          id: string
          incidence_angle_deg: number | null
          indices: Json
          ingested_at: string
          no_data_pixel_count: number | null
          orbit_direction: string | null
          platform: string | null
          processing_version: string | null
          product_name: string | null
          provider: string
          provider_metadata: Json
          quality_flags: Json
          raw_response_path: string | null
          raw_response_sha256: string | null
          relative_orbit: number | null
          run_id: string
          sensor: string
          valid_pixel_count: number | null
          valid_pixel_fraction: number | null
          vh_iqr_db: number | null
          vh_median_db: number | null
          vv_iqr_db: number | null
          vv_median_db: number | null
        }
        Insert: {
          acquired_at?: string | null
          acquisition_key: string
          aggregation_end?: string | null
          aggregation_start?: string | null
          id?: string
          incidence_angle_deg?: number | null
          indices?: Json
          ingested_at?: string
          no_data_pixel_count?: number | null
          orbit_direction?: string | null
          platform?: string | null
          processing_version?: string | null
          product_name?: string | null
          provider: string
          provider_metadata?: Json
          quality_flags?: Json
          raw_response_path?: string | null
          raw_response_sha256?: string | null
          relative_orbit?: number | null
          run_id: string
          sensor: string
          valid_pixel_count?: number | null
          valid_pixel_fraction?: number | null
          vh_iqr_db?: number | null
          vh_median_db?: number | null
          vv_iqr_db?: number | null
          vv_median_db?: number | null
        }
        Update: {
          acquired_at?: string | null
          acquisition_key?: string
          aggregation_end?: string | null
          aggregation_start?: string | null
          id?: string
          incidence_angle_deg?: number | null
          indices?: Json
          ingested_at?: string
          no_data_pixel_count?: number | null
          orbit_direction?: string | null
          platform?: string | null
          processing_version?: string | null
          product_name?: string | null
          provider?: string
          provider_metadata?: Json
          quality_flags?: Json
          raw_response_path?: string | null
          raw_response_sha256?: string | null
          relative_orbit?: number | null
          run_id?: string
          sensor?: string
          valid_pixel_count?: number | null
          valid_pixel_fraction?: number | null
          vh_iqr_db?: number | null
          vh_median_db?: number | null
          vv_iqr_db?: number | null
          vv_median_db?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_observations_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "audit_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_projects: {
        Row: {
          applicability_basis: string | null
          applicability_status: string
          country: string
          created_at: string
          created_by: string
          id: string
          methodology_ref_id: string | null
          monitoring_plan_filename: string | null
          monitoring_plan_sha256: string | null
          monitoring_plan_storage_path: string | null
          project_name: string
          project_reference: string
          project_start_date: string | null
          proponent_name: string | null
          vcs_program_version: string | null
          vcs_template_family: string | null
          vvb_name: string | null
        }
        Insert: {
          applicability_basis?: string | null
          applicability_status?: string
          country?: string
          created_at?: string
          created_by?: string
          id?: string
          methodology_ref_id?: string | null
          monitoring_plan_filename?: string | null
          monitoring_plan_sha256?: string | null
          monitoring_plan_storage_path?: string | null
          project_name: string
          project_reference: string
          project_start_date?: string | null
          proponent_name?: string | null
          vcs_program_version?: string | null
          vcs_template_family?: string | null
          vvb_name?: string | null
        }
        Update: {
          applicability_basis?: string | null
          applicability_status?: string
          country?: string
          created_at?: string
          created_by?: string
          id?: string
          methodology_ref_id?: string | null
          monitoring_plan_filename?: string | null
          monitoring_plan_sha256?: string | null
          monitoring_plan_storage_path?: string | null
          project_name?: string
          project_reference?: string
          project_start_date?: string | null
          proponent_name?: string | null
          vcs_program_version?: string | null
          vcs_template_family?: string | null
          vvb_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_projects_methodology_ref_id_fkey"
            columns: ["methodology_ref_id"]
            isOneToOne: false
            referencedRelation: "audit_methodology_refs"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_quality_checks: {
        Row: {
          check_code: string
          checked_at: string
          expected_or_threshold: Json | null
          explanation: string
          id: string
          observed_value: Json | null
          result: string
          run_id: string
          severity: string
          source_observation_ids: string[]
        }
        Insert: {
          check_code: string
          checked_at?: string
          expected_or_threshold?: Json | null
          explanation: string
          id?: string
          observed_value?: Json | null
          result: string
          run_id: string
          severity: string
          source_observation_ids?: string[]
        }
        Update: {
          check_code?: string
          checked_at?: string
          expected_or_threshold?: Json | null
          explanation?: string
          id?: string
          observed_value?: Json | null
          result?: string
          run_id?: string
          severity?: string
          source_observation_ids?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "audit_quality_checks_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "audit_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_rainfall: {
        Row: {
          daily_disaggregation_method: string | null
          dataset_version: string
          grid_cell_id: string | null
          id: string
          ingested_at: string
          observed_on: string
          period_end: string | null
          period_start: string | null
          provider: string
          rainfall_mm: number | null
          run_id: string
          source_metadata: Json
          source_product_type: string | null
          source_sha256: string | null
          spatial_resolution: string | null
          temporal_support: string
        }
        Insert: {
          daily_disaggregation_method?: string | null
          dataset_version: string
          grid_cell_id?: string | null
          id?: string
          ingested_at?: string
          observed_on: string
          period_end?: string | null
          period_start?: string | null
          provider: string
          rainfall_mm?: number | null
          run_id: string
          source_metadata?: Json
          source_product_type?: string | null
          source_sha256?: string | null
          spatial_resolution?: string | null
          temporal_support?: string
        }
        Update: {
          daily_disaggregation_method?: string | null
          dataset_version?: string
          grid_cell_id?: string | null
          id?: string
          ingested_at?: string
          observed_on?: string
          period_end?: string | null
          period_start?: string | null
          provider?: string
          rainfall_mm?: number | null
          run_id?: string
          source_metadata?: Json
          source_product_type?: string | null
          source_sha256?: string | null
          spatial_resolution?: string | null
          temporal_support?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_rainfall_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "audit_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_runs: {
        Row: {
          app_version: string
          boundary_id: string
          completed_at: string | null
          config_id: string
          created_at: string
          data_sha256: string | null
          field_id: string
          finding: string | null
          id: string
          methodology_ref_id: string | null
          model_id: string | null
          model_version_snapshot: string | null
          monitoring_end: string
          monitoring_start: string
          program_applicability: Json
          project_id: string | null
          project_start_date_snapshot: string | null
          requested_at: string
          requested_by: string
          status: string
          summary: Json
          vcs_program_version_snapshot: string | null
          vcs_template_family_snapshot: string | null
          worker_versions: Json
        }
        Insert: {
          app_version: string
          boundary_id: string
          completed_at?: string | null
          config_id: string
          created_at?: string
          data_sha256?: string | null
          field_id: string
          finding?: string | null
          id?: string
          methodology_ref_id?: string | null
          model_id?: string | null
          model_version_snapshot?: string | null
          monitoring_end: string
          monitoring_start: string
          program_applicability?: Json
          project_id?: string | null
          project_start_date_snapshot?: string | null
          requested_at?: string
          requested_by?: string
          status?: string
          summary?: Json
          vcs_program_version_snapshot?: string | null
          vcs_template_family_snapshot?: string | null
          worker_versions?: Json
        }
        Update: {
          app_version?: string
          boundary_id?: string
          completed_at?: string | null
          config_id?: string
          created_at?: string
          data_sha256?: string | null
          field_id?: string
          finding?: string | null
          id?: string
          methodology_ref_id?: string | null
          model_id?: string | null
          model_version_snapshot?: string | null
          monitoring_end?: string
          monitoring_start?: string
          program_applicability?: Json
          project_id?: string | null
          project_start_date_snapshot?: string | null
          requested_at?: string
          requested_by?: string
          status?: string
          summary?: Json
          vcs_program_version_snapshot?: string | null
          vcs_template_family_snapshot?: string | null
          worker_versions?: Json
        }
        Relationships: [
          {
            foreignKeyName: "audit_runs_boundary_id_fkey"
            columns: ["boundary_id"]
            isOneToOne: false
            referencedRelation: "audit_boundaries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_runs_config_id_fkey"
            columns: ["config_id"]
            isOneToOne: false
            referencedRelation: "audit_configs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_runs_field_id_fkey"
            columns: ["field_id"]
            isOneToOne: false
            referencedRelation: "audit_fields"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_runs_methodology_ref_id_fkey"
            columns: ["methodology_ref_id"]
            isOneToOne: false
            referencedRelation: "audit_methodology_refs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_runs_model_id_fkey"
            columns: ["model_id"]
            isOneToOne: false
            referencedRelation: "audit_model_registry"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_runs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "audit_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_sensitivity_results: {
        Row: {
          evaluated_at: string
          finding: string
          id: string
          result_summary: Json
          run_id: string
          scenario_config_sha256: string
          scenario_key: string
          scenario_parameters: Json
        }
        Insert: {
          evaluated_at?: string
          finding: string
          id?: string
          result_summary: Json
          run_id: string
          scenario_config_sha256: string
          scenario_key: string
          scenario_parameters: Json
        }
        Update: {
          evaluated_at?: string
          finding?: string
          id?: string
          result_summary?: Json
          run_id?: string
          scenario_config_sha256?: string
          scenario_key?: string
          scenario_parameters?: Json
        }
        Relationships: [
          {
            foreignKeyName: "audit_sensitivity_results_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "audit_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_source_registry: {
        Row: {
          attribution_text: string | null
          dataset_name: string
          dataset_version: string | null
          id: string
          intended_use: string
          licence_name: string | null
          licence_url: string | null
          limitations: string | null
          provider: string
          recorded_at: string
          recorded_by: string
          source_family: string
          source_url: string
          spatial_resolution: string | null
          status: string
          temporal_resolution: string | null
        }
        Insert: {
          attribution_text?: string | null
          dataset_name: string
          dataset_version?: string | null
          id?: string
          intended_use: string
          licence_name?: string | null
          licence_url?: string | null
          limitations?: string | null
          provider: string
          recorded_at?: string
          recorded_by?: string
          source_family: string
          source_url: string
          spatial_resolution?: string | null
          status?: string
          temporal_resolution?: string | null
        }
        Update: {
          attribution_text?: string | null
          dataset_name?: string
          dataset_version?: string | null
          id?: string
          intended_use?: string
          licence_name?: string | null
          licence_url?: string | null
          limitations?: string | null
          provider?: string
          recorded_at?: string
          recorded_by?: string
          source_family?: string
          source_url?: string
          spatial_resolution?: string | null
          status?: string
          temporal_resolution?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      create_audit_field_with_boundary: {
        Args: {
          p_country: string
          p_crop: string
          p_district: string
          p_field_code: string
          p_geometry_geojson: Json
          p_is_synthetic: boolean
          p_notes: string
          p_original_filename: string
          p_source_sha256: string
          p_state: string
          p_storage_path: string
          p_village: string
        }
        Returns: {
          area_m2: number
          boundary_id: string
          field_id: string
          vertex_count: number
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
