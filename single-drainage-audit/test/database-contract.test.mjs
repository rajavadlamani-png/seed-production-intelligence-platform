import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../../supabase/migrations/20261129170000_create_audit_field_boundary_ingestion_rpc.sql", import.meta.url), "utf8");
const config = JSON.parse(readFileSync(new URL("../config/screening-v0.1.json", import.meta.url), "utf8"));

test("KML field/boundary RPC is invoker-secured and admin-gated", () => {
  assert.match(migration, /security invoker/i);
  assert.match(migration, /set search_path\s*=\s*''/i);
  assert.match(migration, /audit_private\.is_authorized_admin\(\)/);
  assert.match(migration, /grant execute[\s\S]*to authenticated/i);
  assert.match(migration, /from public, anon/i);
  assert.doesNotMatch(migration, /security definer/i);
});

test("KML ingestion RPC requires source hash and polygon geometry", () => {
  assert.match(migration, /p_source_sha256[\s\S]*\^\[0-9a-f\]\{64\}\$/);
  assert.match(migration, /Polygon','MultiPolygon/);
  assert.match(migration, /geometry_geojson/);
  assert.match(migration, /geometry_bbox/);
  assert.match(migration, /select b\.field_id, b\.id, b\.area_m2, b\.vertex_count/i);
});

test("draft config does not silently freeze unvalidated sensor thresholds", () => {
  assert.equal(config.classification.minimum_state_probability, null);
  assert.equal(config.classification.minimum_top_two_probability_margin, null);
  assert.equal(config.sentinel2.water_index_thresholds, null);
  assert.equal(config.geometry.valid_pixel_percentage_minimum, null);
  assert.equal(config.classification.grade_cap, "Possible");
});
