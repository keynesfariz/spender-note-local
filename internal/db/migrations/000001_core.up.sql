CREATE TABLE app_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  country_code TEXT,
  timezone TEXT,
  currency TEXT,
  llm_provider TEXT NOT NULL DEFAULT 'openai_compatible' CHECK (llm_provider IN ('openai_compatible')),
  llm_base_url TEXT NOT NULL DEFAULT 'http://localhost:9931/v1',
  llm_model TEXT,
  llm_timeout_ms INTEGER NOT NULL DEFAULT 60000 CHECK (llm_timeout_ms > 0),
  sync_batch_limit INTEGER NOT NULL DEFAULT 50 CHECK (sync_batch_limit >= 1 AND sync_batch_limit <= 500),
  llm_assistant_model TEXT NOT NULL DEFAULT ''
) STRICT;

CREATE TABLE gmail_oauth (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  status TEXT NOT NULL DEFAULT 'disconnected' CHECK (status IN ('disconnected', 'connected', 'expired')),
  email_address TEXT,
  access_token TEXT,
  refresh_token TEXT,
  expires_at_utc TEXT,
  scope TEXT
) STRICT;

CREATE TABLE oauth_states (
  state TEXT PRIMARY KEY,
  code_verifier TEXT NOT NULL,
  expires_at_utc TEXT NOT NULL
) STRICT;

CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('credit_card', 'debit_card', 'digital_wallet')),
  currency TEXT NOT NULL CHECK (length(currency) = 3),
  initial_balance_minor INTEGER,
  initial_balance_as_of_utc TEXT NOT NULL CHECK (length(initial_balance_as_of_utc) = 20 AND initial_balance_as_of_utc LIKE '%Z'),
  statement_day INTEGER CHECK (statement_day IS NULL OR (statement_day >= 1 AND statement_day <= 31)),
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('provisional', 'confirmed')),
  created_at_utc TEXT NOT NULL CHECK (length(created_at_utc) = 20 AND created_at_utc LIKE '%Z')
) STRICT;

CREATE TABLE account_identifiers (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  value TEXT NOT NULL CHECK (length(trim(value)) > 0),
  created_at_utc TEXT NOT NULL CHECK (length(created_at_utc) = 20 AND created_at_utc LIKE '%Z'),
  UNIQUE (account_id, value)
) STRICT;

CREATE TABLE account_reconciliations (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  currency TEXT NOT NULL CHECK (length(currency) = 3),
  computed_balance_minor INTEGER NOT NULL,
  actual_balance_minor INTEGER NOT NULL,
  adjustment_minor INTEGER NOT NULL,
  note TEXT,
  recorded_at_utc TEXT NOT NULL CHECK (length(recorded_at_utc) = 20 AND recorded_at_utc LIKE '%Z')
) STRICT;

CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  normalized_name TEXT NOT NULL UNIQUE CHECK (length(normalized_name) > 0),
  icon TEXT NOT NULL CHECK (length(trim(icon)) > 0),
  is_system INTEGER NOT NULL DEFAULT 0 CHECK (is_system IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at_utc TEXT NOT NULL CHECK (length(created_at_utc) = 20 AND created_at_utc LIKE '%Z')
) STRICT;
