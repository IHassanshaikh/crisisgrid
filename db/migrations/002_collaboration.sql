-- ============================================================
-- CrisisGrid — 002_collaboration.sql
-- Sign-up, user directory, tasks, personal to-dos, chat,
-- notifications and saved email drafts.
-- Applied automatically by the API (apps/api/src/db.ts).
-- ============================================================

-- 1. Users: add the "member" role (new sign-ups) and profile fields.
--    SQLite cannot change a CHECK constraint in place, so the table is rebuilt.
--    Sessions are copied aside and restored so nobody is signed out.
CREATE TABLE users_new (
  id            TEXT PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE,
  display_name  TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('coordinator','field_responder','founder','auditor','member')),
  team          TEXT,
  email         TEXT,
  bio           TEXT,
  password_hash TEXT NOT NULL,
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  last_seen_at  TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
INSERT INTO users_new (id, username, display_name, role, team, password_hash, created_at)
  SELECT id, username, display_name, role, team, password_hash, created_at FROM users;

CREATE TABLE sessions_keep AS SELECT * FROM sessions;
DROP TABLE users;
ALTER TABLE users_new RENAME TO users;
INSERT INTO sessions (token_hash, user_id, created_at, expires_at)
  SELECT token_hash, user_id, created_at, expires_at FROM sessions_keep;
DROP TABLE sessions_keep;

CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_idx ON users (lower(username));
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_idx ON users (lower(email)) WHERE email IS NOT NULL;

-- 2. Team tasks, assigned by a coordinator or the founder to a real user.
CREATE TABLE IF NOT EXISTS tasks (
  id            TEXT PRIMARY KEY,
  title         TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
  description   TEXT NOT NULL DEFAULT '',
  priority      TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high','urgent')),
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','under_review','completed')),
  progress      INTEGER NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  deadline      TEXT,
  created_by    TEXT NOT NULL REFERENCES users(id),
  assigned_to   TEXT NOT NULL REFERENCES users(id),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  completed_at  TEXT
);
CREATE INDEX IF NOT EXISTS tasks_assignee_idx ON tasks (assigned_to, status);
CREATE INDEX IF NOT EXISTS tasks_creator_idx ON tasks (created_by, status);

-- Progress history: every change and comment on a task, in order.
CREATE TABLE IF NOT EXISTS task_updates (
  id           TEXT PRIMARY KEY,
  task_id      TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id      TEXT NOT NULL REFERENCES users(id),
  kind         TEXT NOT NULL CHECK (kind IN ('created','status','comment','edited','reassigned')),
  from_status  TEXT,
  to_status    TEXT,
  progress     INTEGER,
  note         TEXT,
  created_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS task_updates_task_idx ON task_updates (task_id, created_at);

-- 3. Personal to-do items. Private to their owner; separate from team tasks.
CREATE TABLE IF NOT EXISTS todos (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title         TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  notes         TEXT NOT NULL DEFAULT '',
  priority      TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high')),
  due_at        TEXT,
  done          INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0,1)),
  completed_at  TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS todos_user_idx ON todos (user_id, done);

-- 4. Direct messages between users.
CREATE TABLE IF NOT EXISTS messages (
  id            TEXT PRIMARY KEY,
  sender_id     TEXT NOT NULL REFERENCES users(id),
  recipient_id  TEXT NOT NULL REFERENCES users(id),
  body          TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  created_at    TEXT NOT NULL,
  read_at       TEXT,
  CHECK (sender_id <> recipient_id)
);
CREATE INDEX IF NOT EXISTS messages_pair_idx ON messages (sender_id, recipient_id, created_at);
CREATE INDEX IF NOT EXISTS messages_unread_idx ON messages (recipient_id, read_at);

-- 5. In-app notifications.
CREATE TABLE IF NOT EXISTS notifications (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,
  title       TEXT NOT NULL,
  body        TEXT NOT NULL DEFAULT '',
  link        TEXT,
  created_at  TEXT NOT NULL,
  read_at     TEXT
);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications (user_id, read_at, created_at);

-- 6. Email drafts a user chose to save from the AI email agent (or edited by hand).
CREATE TABLE IF NOT EXISTS email_drafts (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient     TEXT NOT NULL,
  subject       TEXT NOT NULL,
  body          TEXT NOT NULL,
  purpose       TEXT NOT NULL DEFAULT '',
  context       TEXT NOT NULL DEFAULT '',
  tone          TEXT NOT NULL DEFAULT 'formal',
  instructions  TEXT NOT NULL DEFAULT '',
  model_name    TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS email_drafts_user_idx ON email_drafts (user_id, updated_at);
