ALTER TABLE app_settings ADD COLUMN thousand_separator TEXT NOT NULL DEFAULT ',' CHECK (thousand_separator IN (',', '.', ' ', '''', ''));
ALTER TABLE app_settings ADD COLUMN decimal_separator TEXT NOT NULL DEFAULT '.' CHECK (decimal_separator IN ('.', ','));
