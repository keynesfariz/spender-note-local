CREATE INDEX idx_account_reconciliations_acct_time
  ON account_reconciliations(account_id, recorded_at_utc DESC);

CREATE UNIQUE INDEX idx_sync_runs_single_running
  ON sync_runs(status) WHERE status = 'running';

CREATE INDEX idx_raw_emails_status_date
  ON raw_emails(status, internal_date_ms ASC);

CREATE INDEX idx_raw_emails_sender_date
  ON raw_emails(sender_id, internal_date_ms);

CREATE INDEX idx_email_extractions_triage_state_occurred
  ON email_extractions(triage_state, occurred_at_utc DESC);

CREATE INDEX idx_email_extractions_triage_signature_state
  ON email_extractions(triage_signature_key, triage_state);

CREATE INDEX idx_transactions_currency_occurred
  ON transactions(currency, occurred_at_utc);

CREATE INDEX idx_transactions_category_occurred
  ON transactions(category_id, occurred_at_utc);

CREATE INDEX idx_transactions_occurred_reviewed
  ON transactions(occurred_at_utc DESC, reviewed);

CREATE INDEX idx_transactions_page_order
  ON transactions(occurred_at_utc DESC, created_at_utc DESC, id DESC,
           source_type, account_id, amount_minor, currency, category_id, remark,
           remark_user_edited, manual_override, reviewed, note, updated_at_utc,
           kind, destination_account_id, destination_amount_minor,
           destination_currency, source_posted_at_utc, destination_posted_at_utc,
           ambiguous_source_amount);

CREATE INDEX idx_transactions_account_movements
  ON transactions(account_id, occurred_at_utc, kind, currency, amount_minor, source_posted_at_utc);

CREATE INDEX idx_transactions_destination_movements
  ON transactions(destination_account_id, occurred_at_utc, kind, destination_currency, destination_amount_minor, destination_posted_at_utc)
  WHERE destination_account_id IS NOT NULL;

CREATE INDEX idx_transactions_category_page
  ON transactions(category_id, occurred_at_utc DESC, created_at_utc DESC, id DESC);

CREATE INDEX idx_transaction_sources_tx
  ON transaction_sources(transaction_id);

CREATE INDEX idx_transaction_tags_tag
  ON transaction_tags(tag_id, transaction_id);

CREATE INDEX idx_assistant_threads_updated
  ON assistant_threads(updated_at DESC);

CREATE INDEX idx_assistant_messages_thread_created
  ON assistant_messages(thread_id, created_at ASC);

CREATE INDEX idx_categories_name ON categories(name);

INSERT INTO categories (id, name, normalized_name, icon, is_system, sort_order, created_at_utc) VALUES
  ('cat-housing', 'Housing', 'housing', 'Home', 0, 1, '2026-01-01T00:00:00Z'),
  ('cat-bills-utilities', 'Bills & Utilities', 'bills & utilities', 'Zap', 0, 2, '2026-01-01T00:00:00Z'),
  ('cat-food', 'Food', 'food', 'Croissant', 0, 3, '2026-01-01T00:00:00Z'),
  ('cat-dining-out', 'Dining Out', 'dining out', 'HandPlatter', 0, 4, '2026-01-01T00:00:00Z'),
  ('cat-entertainment', 'Entertainment', 'entertainment', 'Film', 0, 5, '2026-01-01T00:00:00Z'),
  ('cat-shopping', 'Shopping', 'shopping', 'ShoppingCart', 0, 6, '2026-01-01T00:00:00Z'),
  ('cat-groceries', 'Groceries', 'groceries', 'Carton', 0, 7, '2026-01-01T00:00:00Z'),
  ('cat-personal-care', 'Personal Care', 'personal care', 'PerfumeBottle', 0, 8, '2026-01-01T00:00:00Z'),
  ('cat-health', 'Health', 'health', 'Cross', 0, 9, '2026-01-01T00:00:00Z'),
  ('cat-education', 'Education', 'education', 'GraduationCap', 0, 10, '2026-01-01T00:00:00Z'),
  ('cat-transport', 'Transport', 'transport', 'Car', 0, 11, '2026-01-01T00:00:00Z'),
  ('cat-travel', 'Travel', 'travel', 'Plane', 0, 12, '2026-01-01T00:00:00Z'),
  ('cat-other', 'Other', 'other', 'Ellipsis', 1, 999, '2026-01-01T00:00:00Z');
