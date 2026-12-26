-- Krikbuzz Live initial schema (PostgreSQL)

CREATE TABLE IF NOT EXISTS schema_migrations (
  name text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash text NOT NULL,
  name text NOT NULL,
  role text NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin', 'superadmin')),
  muted_until timestamptz,
  banned boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Enforce that at most one superadmin can ever exist at the database level
CREATE UNIQUE INDEX IF NOT EXISTS users_single_superadmin_idx
  ON users (role)
  WHERE role = 'superadmin';

CREATE TABLE IF NOT EXISTS matches (
  id text PRIMARY KEY,
  title text NOT NULL,
  team_a text NOT NULL,
  team_b text NOT NULL,
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'live', 'innings_break', 'completed', 'cancelled')),
  starts_at timestamptz NOT NULL,
  overs_limit integer NOT NULL DEFAULT 20 CHECK (overs_limit BETWEEN 1 AND 50),
  current_cycle integer NOT NULL DEFAULT 1,
  is_demo boolean NOT NULL DEFAULT false,
  seed integer NOT NULL DEFAULT 42,
  script_index integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS matches_status_starts_idx
  ON matches (status, starts_at);

CREATE TABLE IF NOT EXISTS balls (
  id bigserial PRIMARY KEY,
  match_id text NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  cycle integer NOT NULL,
  seq integer NOT NULL,
  innings smallint NOT NULL CHECK (innings IN (1, 2)),
  over_num smallint NOT NULL CHECK (over_num >= 1),
  ball_in_over smallint NOT NULL CHECK (ball_in_over >= 1),
  striker text NOT NULL,
  non_striker text NOT NULL,
  bowler text NOT NULL,
  runs_off_bat smallint NOT NULL DEFAULT 0 CHECK (runs_off_bat >= 0),
  extras_type text CHECK (extras_type IS NULL OR extras_type IN ('wide', 'noball', 'bye', 'legbye')),
  extras_runs smallint NOT NULL DEFAULT 0 CHECK (extras_runs >= 0),
  wicket_type text,
  dismissed_player text,
  legal boolean NOT NULL,
  commentary text,
  event_key text NOT NULL,
  ts timestamptz NOT NULL DEFAULT now(),
  UNIQUE (match_id, seq)
);

CREATE INDEX IF NOT EXISTS balls_match_cycle_innings_over_idx
  ON balls (match_id, cycle, innings, over_num);

CREATE TABLE IF NOT EXISTS commentary_cache (
  event_key text PRIMARY KEY,
  text text NOT NULL,
  provider text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS innings_summaries (
  id bigserial PRIMARY KEY,
  match_id text NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  cycle integer NOT NULL,
  innings smallint NOT NULL CHECK (innings IN (1, 2)),
  summary_text text NOT NULL,
  highlights jsonb NOT NULL DEFAULT '[]'::jsonb,
  provider text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (match_id, cycle, innings)
);

CREATE TABLE IF NOT EXISTS predictions (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  match_id text NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  cycle integer NOT NULL,
  innings smallint NOT NULL CHECK (innings IN (1, 2)),
  over_num smallint NOT NULL CHECK (over_num >= 1),
  bucket text NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
  points smallint,
  actual_runs smallint,
  scored_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, match_id, cycle, innings, over_num)
);

CREATE INDEX IF NOT EXISTS predictions_match_cycle_over_idx
  ON predictions (match_id, cycle, innings, over_num);

CREATE TABLE IF NOT EXISTS leaderboard_scores (
  match_id text NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  cycle integer NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  points integer NOT NULL DEFAULT 0,
  exact_hits integer NOT NULL DEFAULT 0,
  adjacent_hits integer NOT NULL DEFAULT 0,
  predictions_count integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, cycle, user_id)
);

CREATE INDEX IF NOT EXISTS leaderboard_scores_rank_idx
  ON leaderboard_scores (match_id, cycle, points DESC, exact_hits DESC, user_id);

CREATE TABLE IF NOT EXISTS chat_messages (
  id bigserial PRIMARY KEY,
  match_id text NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_name text NOT NULL,
  text text NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS chat_messages_match_created_idx
  ON chat_messages (match_id, created_at DESC);

CREATE TABLE IF NOT EXISTS audit_logs (
  id bigserial PRIMARY KEY,
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS audit_logs_created_idx
  ON audit_logs (created_at DESC);

CREATE TABLE IF NOT EXISTS ai_usage (
  id bigserial PRIMARY KEY,
  provider text NOT NULL,
  model text NOT NULL,
  feature text NOT NULL CHECK (feature IN ('commentary', 'ask', 'moderation', 'summary')),
  status text NOT NULL CHECK (status IN ('ok', 'fallback', 'error', 'rate_limited')),
  latency_ms integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_usage_created_idx
  ON ai_usage (created_at DESC);
