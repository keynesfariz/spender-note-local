CREATE TABLE senders (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  role_hint TEXT NOT NULL DEFAULT 'auto' CHECK (role_hint IN ('auto', 'card_charge', 'receipt')),
  default_account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  backfill_from_utc TEXT NOT NULL CHECK (length(backfill_from_utc) = 20 AND backfill_from_utc LIKE '%Z'),
  last_internal_date_ms INTEGER,
  last_sync_at_utc TEXT
) STRICT;

CREATE TRIGGER senders_validate_default_account_insert
BEFORE INSERT ON senders
WHEN NEW.default_account_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM accounts WHERE id = NEW.default_account_id)
BEGIN
  SELECT RAISE(ABORT, 'sender default account does not exist');
END;

CREATE TRIGGER senders_validate_default_account_update
BEFORE UPDATE OF default_account_id ON senders
WHEN NEW.default_account_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM accounts WHERE id = NEW.default_account_id)
BEGIN
  SELECT RAISE(ABORT, 'sender default account does not exist');
END;

CREATE TABLE sender_triage_policies (
  id TEXT PRIMARY KEY,
  sender_email TEXT NOT NULL,
  signature_key TEXT NOT NULL,
  subject_pattern TEXT NOT NULL,
  body_cue TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL CHECK (action IN ('admit', 'ignore')),
  created_at_utc TEXT NOT NULL,
  updated_at_utc TEXT NOT NULL,
  UNIQUE (sender_email, signature_key)
) STRICT;

CREATE TABLE sync_runs (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'partial_error', 'failed', 'cancelled', 'interrupted')),
  phase TEXT NOT NULL CHECK (phase IN ('preflight', 'fetching', 'syncing', 'extracting', 'done')),
  llm_provider TEXT NOT NULL,
  llm_model TEXT NOT NULL,
  fetched_count INTEGER NOT NULL DEFAULT 0,
  cleaned_count INTEGER NOT NULL DEFAULT 0,
  imported_count INTEGER NOT NULL DEFAULT 0,
  merged_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  has_more_emails INTEGER NOT NULL DEFAULT 0 CHECK (has_more_emails IN (0, 1)),
  provisional_accounts_created INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  started_at_utc TEXT NOT NULL CHECK (length(started_at_utc) = 20 AND started_at_utc LIKE '%Z'),
  finished_at_utc TEXT
) STRICT;

CREATE TABLE raw_emails (
  id TEXT PRIMARY KEY,
  gmail_message_id TEXT NOT NULL UNIQUE,
  sender_id TEXT REFERENCES senders(id) ON DELETE SET NULL,
  from_address TEXT NOT NULL,
  subject TEXT NOT NULL,
  cleaned_text TEXT NOT NULL,
  internal_date_ms INTEGER NOT NULL,
  received_at_utc TEXT NOT NULL CHECK (length(received_at_utc) = 20 AND received_at_utc LIKE '%Z'),
  status TEXT NOT NULL CHECK (status IN ('pending', 'extracted', 'non_transaction', 'failed', 'dismissed')),
  error_message TEXT
) STRICT;

CREATE TABLE email_extractions (
  id TEXT PRIMARY KEY,
  email_id TEXT NOT NULL UNIQUE REFERENCES raw_emails(id) ON DELETE CASCADE,
  email_kind TEXT NOT NULL CHECK (email_kind IN ('card_charge', 'receipt', 'non_transaction')),
  amount_minor INTEGER,
  currency TEXT,
  occurred_at_utc TEXT,
  merchant_raw TEXT,
  category TEXT,
  payment_method_raw TEXT,
  bank_account_hint TEXT,
  llm_account_id TEXT,
  reference_code TEXT,
  extraction_model TEXT NOT NULL,
  raw_llm_json TEXT NOT NULL,
  account_type_guess TEXT,
  triage_signature_key TEXT,
  triage_subject_pattern TEXT,
  triage_body_cue TEXT,
  triage_state TEXT CHECK (triage_state IS NULL OR triage_state IN ('ghost', 'ignored', 'promoted')),
  CHECK (
    email_kind = 'non_transaction'
    OR (amount_minor > 0 AND currency IS NOT NULL AND occurred_at_utc IS NOT NULL)
  )
) STRICT;
