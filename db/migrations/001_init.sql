-- RegelSatz Studio — PostgreSQL 16 Schema Migration (001_init.sql)
-- Follows PostgreSQL best practices:
--   * bigint generated always as identity primary keys
--   * text + CHECK constraints (no arbitrary varchar limits)
--   * timestamptz on all timestamps
--   * Explicit indexes on all foreign keys and common WHERE/ORDER BY columns
--   * Optimistic locking (`version`) on documents to prevent lost updates (409 Conflict)
--   * Idempotent DDL safe for repeated execution

SET statement_timeout = '15s';

CREATE TABLE IF NOT EXISTS documents (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  scenario_id TEXT NOT NULL,
  title TEXT NOT NULL,
  sector TEXT NOT NULL CHECK (sector IN ('Hochschule', 'Behörde', 'Verband')),
  subtitle TEXT NOT NULL DEFAULT '',
  rules_json JSONB NOT NULL,
  blocks_json JSONB NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_by TEXT NOT NULL DEFAULT 'system_seed',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS documents_sector_updated_idx
  ON documents (sector, updated_at DESC);

CREATE TABLE IF NOT EXISTS solver_runs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  document_id BIGINT REFERENCES documents(id) ON DELETE CASCADE,
  document_code TEXT NOT NULL,
  algorithm TEXT NOT NULL CHECK (algorithm IN ('naive_greedy', 'beam_search', 'simulated_annealing')),
  seed INTEGER NOT NULL CHECK (seed >= 0),
  iterations INTEGER NOT NULL CHECK (iterations >= 1),
  duration_ms INTEGER NOT NULL CHECK (duration_ms >= 0),
  score INTEGER NOT NULL CHECK (score BETWEEN 0 AND 100),
  baseline_greedy_score INTEGER NOT NULL CHECK (baseline_greedy_score BETWEEN 0 AND 100),
  delta_vs_greedy INTEGER NOT NULL,
  hard_violations INTEGER NOT NULL CHECK (hard_violations >= 0),
  soft_violations INTEGER NOT NULL CHECK (soft_violations >= 0),
  layout_checksum TEXT NOT NULL,
  result_json JSONB NOT NULL,
  actor_sub TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS solver_runs_document_id_created_idx
  ON solver_runs (document_id, created_at DESC);

CREATE INDEX IF NOT EXISTS solver_runs_document_code_created_idx
  ON solver_runs (document_code, created_at DESC);

CREATE TABLE IF NOT EXISTS agent_plans (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  document_id BIGINT REFERENCES documents(id) ON DELETE CASCADE,
  document_code TEXT NOT NULL,
  prompt_sanitized TEXT NOT NULL,
  pii_redactions_count INTEGER NOT NULL DEFAULT 0 CHECK (pii_redactions_count >= 0),
  added_blocks_count INTEGER NOT NULL CHECK (added_blocks_count >= 0),
  updated_rule_summary TEXT NOT NULL,
  steps_json JSONB NOT NULL,
  actor_sub TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS agent_plans_document_id_created_idx
  ON agent_plans (document_id, created_at DESC);

CREATE TABLE IF NOT EXISTS oidc_auth_codes (
  code_hash TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  code_challenge TEXT NOT NULL,
  code_challenge_method TEXT NOT NULL CHECK (code_challenge_method = 'S256'),
  subject TEXT NOT NULL,
  display_name TEXT NOT NULL,
  organization TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('dtp_engineer', 'publikations_pruefer')),
  scope TEXT NOT NULL,
  used BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS oidc_auth_codes_expires_idx
  ON oidc_auth_codes (expires_at);

CREATE TABLE IF NOT EXISTS audit_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_type TEXT NOT NULL,
  actor_sub TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  document_code TEXT,
  http_status INTEGER NOT NULL CHECK (http_status BETWEEN 100 AND 599),
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS audit_events_actor_created_idx
  ON audit_events (actor_sub, created_at DESC);

CREATE INDEX IF NOT EXISTS audit_events_document_created_idx
  ON audit_events (document_code, created_at DESC);
