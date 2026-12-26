-- WhatsApp-style group admin features: member tracking, roles, removals, admin-only messaging
ALTER TABLE chat_groups
  ADD COLUMN IF NOT EXISTS only_admins_send boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS chat_group_members (
  group_id uuid NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_name text NOT NULL,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  removed_at timestamptz,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);

CREATE INDEX IF NOT EXISTS chat_group_members_user_idx
  ON chat_group_members (user_id, removed_at);
