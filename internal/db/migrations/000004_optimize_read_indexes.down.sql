DROP INDEX IF EXISTS idx_categories_name;
DROP INDEX IF EXISTS idx_transactions_category_page;
DROP INDEX IF EXISTS idx_transactions_destination_movements;
DROP INDEX IF EXISTS idx_transactions_account_movements;
DROP INDEX IF EXISTS idx_transactions_page_order;

CREATE INDEX idx_transactions_destination_account ON transactions(destination_account_id)
  WHERE destination_account_id IS NOT NULL;
CREATE INDEX idx_transactions_account_occurred
  ON transactions(account_id, occurred_at_utc);
CREATE INDEX idx_transactions_occurred
  ON transactions(occurred_at_utc DESC);
