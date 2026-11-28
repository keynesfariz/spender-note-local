DROP TABLE IF EXISTS transactions_new;

CREATE TABLE transactions_new (
  id TEXT PRIMARY KEY,
  source_type TEXT NOT NULL CHECK (source_type IN ('gmail', 'manual')),
  account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL CHECK (length(currency) = 3),
  occurred_at_utc TEXT NOT NULL CHECK (length(occurred_at_utc) = 20 AND occurred_at_utc LIKE '%Z'),
  category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  remark TEXT NOT NULL CHECK (length(trim(remark)) > 0),
  remark_user_edited INTEGER NOT NULL DEFAULT 0 CHECK (remark_user_edited IN (0, 1)),
  manual_override INTEGER NOT NULL DEFAULT 0 CHECK (manual_override IN (0, 1)),
  reviewed INTEGER NOT NULL DEFAULT 1 CHECK (reviewed IN (0, 1)),
  note TEXT,
  created_at_utc TEXT NOT NULL CHECK (length(created_at_utc) = 20 AND created_at_utc LIKE '%Z'),
  updated_at_utc TEXT NOT NULL CHECK (length(updated_at_utc) = 20 AND updated_at_utc LIKE '%Z'),
  kind TEXT NOT NULL DEFAULT 'expense'
  CHECK (kind IN ('expense', 'income', 'transfer')),
  destination_account_id TEXT REFERENCES accounts(id) ON DELETE RESTRICT,
  destination_amount_minor INTEGER,
  destination_currency TEXT,
  source_posted_at_utc TEXT
  CHECK (source_posted_at_utc IS NULL OR (kind = 'transfer' AND length(source_posted_at_utc) = 20 AND source_posted_at_utc LIKE '%Z')),
  destination_posted_at_utc TEXT CHECK (
  (destination_posted_at_utc IS NULL OR (kind = 'transfer' AND length(destination_posted_at_utc) = 20 AND destination_posted_at_utc LIKE '%Z'))
  AND (
    (kind = 'transfer' AND account_id IS NOT NULL AND destination_account_id IS NOT NULL
      AND account_id <> destination_account_id
      AND destination_amount_minor IS NOT NULL AND destination_amount_minor > 0
      AND destination_currency IS NOT NULL AND length(destination_currency) = 3
      AND (currency <> destination_currency OR amount_minor = destination_amount_minor))
    OR (kind IN ('expense', 'income') AND destination_account_id IS NULL
      AND destination_amount_minor IS NULL AND destination_currency IS NULL
      AND (kind <> 'income' OR account_id IS NOT NULL))
  )
),
  ambiguous_source_amount INTEGER NOT NULL DEFAULT 0
  CHECK (ambiguous_source_amount IN (0, 1))
) STRICT;

INSERT INTO transactions_new (
  id, source_type, account_id, amount_minor, currency, occurred_at_utc,
  category_id, remark, remark_user_edited, manual_override, reviewed, note,
  created_at_utc, updated_at_utc, kind, destination_account_id,
  destination_amount_minor, destination_currency, source_posted_at_utc,
  destination_posted_at_utc, ambiguous_source_amount
)
SELECT
  id,
  source_type,
  account_id,
  amount_minor,
  currency,
  occurred_at_utc,
  category_id,
  COALESCE(NULLIF(trim(remark), ''), NULLIF(trim(merchant), ''), 'Unknown'),
  remark_user_edited,
  manual_override,
  reviewed,
  note,
  created_at_utc,
  updated_at_utc,
  kind,
  destination_account_id,
  destination_amount_minor,
  destination_currency,
  source_posted_at_utc,
  destination_posted_at_utc,
  ambiguous_source_amount
FROM transactions;

DROP TABLE transactions;
ALTER TABLE transactions_new RENAME TO transactions;

CREATE INDEX idx_transactions_occurred
  ON transactions(occurred_at_utc DESC);
CREATE INDEX idx_transactions_account_occurred
  ON transactions(account_id, occurred_at_utc);
CREATE INDEX idx_transactions_occurred_reviewed
  ON transactions(occurred_at_utc DESC, reviewed);
CREATE INDEX idx_transactions_destination_account
  ON transactions(destination_account_id)
  WHERE destination_account_id IS NOT NULL;
CREATE INDEX idx_transactions_currency_occurred
  ON transactions(currency, occurred_at_utc);
CREATE INDEX idx_transactions_category_occurred
  ON transactions(category_id, occurred_at_utc);
