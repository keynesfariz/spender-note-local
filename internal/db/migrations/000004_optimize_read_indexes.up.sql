-- Covering index in ledger page order. Serves unfiltered pagination
-- (occurred_at_utc DESC, created_at_utc DESC, id DESC) without a sort,
-- month-range scans for summaries and assistant aggregations, and
-- index-only counts/searches over the trailing columns. Trailing columns
-- are key columns because this SQLite build rejects INCLUDE.
CREATE INDEX idx_transactions_page_order
  ON transactions(occurred_at_utc DESC, created_at_utc DESC, id DESC,
           source_type, account_id, amount_minor, currency, category_id, remark,
           remark_user_edited, manual_override, reviewed, note, updated_at_utc,
           kind, destination_account_id, destination_amount_minor,
           destination_currency, source_posted_at_utc, destination_posted_at_utc,
           ambiguous_source_amount);

-- Account movement scans for balance projection: source side.
CREATE INDEX idx_transactions_account_movements
  ON transactions(account_id, occurred_at_utc, kind, currency, amount_minor, source_posted_at_utc);

-- Account movement scans for balance projection: destination side.
CREATE INDEX idx_transactions_destination_movements
  ON transactions(destination_account_id, occurred_at_utc, kind, destination_currency, destination_amount_minor, destination_posted_at_utc)
  WHERE destination_account_id IS NOT NULL;

-- Category-filtered pagination in ledger page order.
CREATE INDEX idx_transactions_category_page
  ON transactions(category_id, occurred_at_utc DESC, created_at_utc DESC, id DESC);

-- Category-name lookup used by the taxonomy filter subquery.
CREATE INDEX idx_categories_name ON categories(name);

-- Superseded by the covering indexes above (identical leading columns and
-- partial predicate); dropping them avoids maintaining duplicate indexes.
DROP INDEX IF EXISTS idx_transactions_occurred;
DROP INDEX IF EXISTS idx_transactions_account_occurred;
DROP INDEX IF EXISTS idx_transactions_destination_account;
