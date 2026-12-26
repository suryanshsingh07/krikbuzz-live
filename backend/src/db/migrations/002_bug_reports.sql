-- Bug reports with instant screenshots routed to superadmin
CREATE TABLE IF NOT EXISTS bug_reports (
  id bigserial PRIMARY KEY,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  reporter_name text NOT NULL,
  reporter_email text,
  page_url text NOT NULL,
  device_info text NOT NULL,
  description text NOT NULL,
  screenshot_data text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS bug_reports_created_idx
  ON bug_reports (created_at DESC);
