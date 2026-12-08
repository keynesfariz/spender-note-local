CREATE TABLE assistant_threads (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  created_at TEXT NOT NULL CHECK (length(created_at) = 20 AND created_at LIKE '%Z'),
  updated_at TEXT NOT NULL CHECK (length(updated_at) = 20 AND updated_at LIKE '%Z')
) STRICT;

CREATE INDEX idx_assistant_threads_updated
  ON assistant_threads(updated_at DESC);

CREATE TABLE assistant_messages (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES assistant_threads(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  artifacts_json TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL CHECK (length(created_at) = 20 AND created_at LIKE '%Z')
) STRICT;

CREATE INDEX idx_assistant_messages_thread_created
  ON assistant_messages(thread_id, created_at ASC);

ALTER TABLE app_settings
  ADD COLUMN llm_assistant_model TEXT NOT NULL DEFAULT '';
