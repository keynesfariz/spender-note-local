package db

import (
	"database/sql"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	_ "github.com/glebarez/sqlite"
	"github.com/golang-migrate/migrate/v4"
	"github.com/golang-migrate/migrate/v4/source/iofs"
	"gorm.io/gorm"
)

func TestOpenDatabase_FreshSchemaDefaultsAndIndexes(t *testing.T) {
	gdb, err := OpenDatabase(":memory:", false)
	if err != nil {
		t.Fatalf("open fresh db: %v", err)
	}

	var s AppSetting
	if err := gdb.First(&s, 1).Error; err != nil {
		t.Fatalf("load app_settings: %v", err)
	}
	if s.LlmProvider != "openai_compatible" {
		t.Fatalf("expected llm_provider=openai_compatible, got %q", s.LlmProvider)
	}
	if s.LlmBaseURL != DefaultLlmBaseURL {
		t.Fatalf("expected llm_base_url=%q, got %q", DefaultLlmBaseURL, s.LlmBaseURL)
	}
	if s.LlmModel != nil {
		t.Fatalf("expected llm_model=nil, got %q", *s.LlmModel)
	}

	var mig struct {
		Version int  `gorm:"column:version"`
		Dirty   bool `gorm:"column:dirty"`
	}
	if err := gdb.Raw(`SELECT version, dirty FROM schema_migrations`).Scan(&mig).Error; err != nil {
		t.Fatalf("read schema_migrations: %v", err)
	}
	if mig.Version != 4 || mig.Dirty {
		t.Fatalf("expected schema_migrations version=4 dirty=false, got version=%d dirty=%v", mig.Version, mig.Dirty)
	}

	for _, idxName := range []string{
		"idx_transactions_occurred_reviewed",
		"idx_transactions_currency_occurred",
		"idx_transactions_category_occurred",
		"idx_raw_emails_sender_date",
		"idx_transaction_tags_tag",
		"idx_email_extractions_triage_state_occurred",
		"idx_email_extractions_triage_signature_state",
		"idx_transactions_page_order",
		"idx_transactions_account_movements",
		"idx_transactions_destination_movements",
		"idx_transactions_category_page",
		"idx_categories_name",
	} {
		var found string
		if err := gdb.Raw(`SELECT name FROM sqlite_master WHERE type = 'index' AND name = ?`, idxName).Scan(&found).Error; err != nil {
			t.Fatalf("check index %s: %v", idxName, err)
		}
		if found != idxName {
			t.Fatalf("expected index %s to exist", idxName)
		}
	}

	var cats []Category
	if err := gdb.Order("is_system ASC, sort_order ASC").Find(&cats).Error; err != nil {
		t.Fatalf("load seeded categories: %v", err)
	}
	if len(cats) != 13 {
		t.Fatalf("expected 13 seeded categories, got %d", len(cats))
	}
	if cats[0].Name != "Housing" || cats[0].Icon != "Home" || cats[0].IsSystem != 0 {
		t.Fatalf("unexpected first seeded category: %+v", cats[0])
	}
	last := cats[len(cats)-1]
	if last.Name != "Other" || last.Icon != "Ellipsis" || last.IsSystem != 1 {
		t.Fatalf("expected 'Other' as read-only system category at end, got %+v", last)
	}

	transaction := Transaction{
		ID: "tx1", SourceType: "manual", CategoryID: "missing", AmountMinor: 100,
		Currency: "USD", Remark: "Store", OccurredAtUtc: "2026-11-23T00:00:00Z",
		CreatedAtUtc: "2026-11-23T00:00:00Z", UpdatedAtUtc: "2026-11-23T00:00:00Z",
	}
	if err := gdb.Create(&transaction).Error; err == nil || !strings.Contains(err.Error(), "FOREIGN KEY constraint failed") {
		t.Fatalf("expected transaction with an unknown category ID to fail the foreign key check, got %v", err)
	}
	transaction.CategoryID = last.ID
	if err := gdb.Create(&transaction).Error; err != nil {
		t.Fatalf("insert transaction with seeded category: %v", err)
	}
	if err := gdb.Create(&Transaction{
		ID: "tx-blank-remark", SourceType: "manual", CategoryID: last.ID, AmountMinor: 100,
		Currency: "USD", Remark: "   ", OccurredAtUtc: "2026-11-23T00:00:00Z",
		CreatedAtUtc: "2026-11-23T00:00:00Z", UpdatedAtUtc: "2026-11-23T00:00:00Z",
	}).Error; err == nil || !strings.Contains(err.Error(), "CHECK constraint failed") {
		t.Fatalf("expected blank remark to fail CHECK constraint, got %v", err)
	}
	if err := gdb.Delete(&last).Error; err == nil || !strings.Contains(err.Error(), "FOREIGN KEY constraint failed") {
		t.Fatalf("expected deleting a linked category to fail the foreign key check, got %v", err)
	}

	run := SyncRun{
		ID:           "run-syncing-1",
		Status:       "running",
		Phase:        "syncing",
		LlmProvider:  "openai_compatible",
		LlmModel:     "qwen2.5",
		StartedAtUtc: "2026-11-23T00:00:00Z",
	}
	if err := gdb.Create(&run).Error; err != nil {
		t.Fatalf("expected sync_runs to accept phase='syncing', got error: %v", err)
	}
}

func TestOpenDatabase_RejectsUnsupportedMigrationVersion(t *testing.T) {
	path := filepath.Join(t.TempDir(), "spender.db")
	gdb, err := OpenDatabase(path, false)
	if err != nil {
		t.Fatal(err)
	}
	sqlDB, err := gdb.DB()
	if err != nil {
		t.Fatal(err)
	}
	defer sqlDB.Close()
	if err := gdb.Exec("UPDATE schema_migrations SET version = 8").Error; err != nil {
		t.Fatal(err)
	}

	if _, err := OpenDatabase(path, false); err == nil || !strings.Contains(err.Error(), "schema version 8 is outside the current migration history") {
		t.Fatalf("expected an explicit unsupported version error, got %v", err)
	}
	var version int
	if err := gdb.Raw("SELECT version FROM schema_migrations").Scan(&version).Error; err != nil || version != 8 {
		t.Fatalf("unsupported migration version changed: version=%d err=%v", version, err)
	}
}

func TestOpenDatabase_ConcurrentStartupMigrationsSerializeCleanly(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "concurrent.db")

	const workers = 6
	var wg sync.WaitGroup
	errs := make(chan error, workers)
	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			gdb, err := OpenDatabase(dbPath, false)
			if err != nil {
				errs <- err
				return
			}
			if sqlDB, err := gdb.DB(); err == nil {
				_ = sqlDB.Close()
			}
		}()
	}
	wg.Wait()
	close(errs)

	for err := range errs {
		t.Fatalf("concurrent OpenDatabase failed: %v", err)
	}
}

func TestOpenDatabase_PreservesExistingDirectoryPermissions(t *testing.T) {
	for name, dsn := range map[string]func(string) string{
		"plain": func(path string) string { return path },
		"query": func(path string) string { return path + "?_pragma=busy_timeout(5000)" },
		"URI": func(path string) string {
			return (&url.URL{Scheme: "file", Path: path, RawQuery: "mode=rwc"}).String()
		},
	} {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			if err := os.Chmod(dir, 0o755); err != nil {
				t.Fatal(err)
			}
			path := filepath.Join(dir, "ledger file.db")
			gdb, err := OpenDatabase(dsn(path), false)
			if err != nil {
				t.Fatal(err)
			}
			sqlDB, err := gdb.DB()
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = sqlDB.Close() })
			for path, want := range map[string]os.FileMode{
				dir: 0o755, path: 0o600, path + "-wal": 0o600,
				path + "-shm": 0o600, path + ".migrate.lock": 0o600,
			} {
				info, err := os.Stat(path)
				if err != nil {
					t.Fatal(err)
				}
				if got := info.Mode().Perm(); got != want {
					t.Errorf("%s mode = %04o, want %04o", path, got, want)
				}
			}
		})
	}
}

func TestOpenDatabase_FreshTriageConstraints(t *testing.T) {
	gdb, err := OpenDatabase(":memory:", false)
	if err != nil {
		t.Fatal(err)
	}

	if err := gdb.Create(&SenderTriagePolicy{
		ID:             "pol-1",
		SenderEmail:    "bca@bca.co.id",
		SignatureKey:   "sig-1",
		SubjectPattern: "internet transaction journal",
		BodyCue:        "transaction type: qris payment",
		Action:         "admit",
		CreatedAtUtc:   "2026-11-24T12:00:00Z",
		UpdatedAtUtc:   "2026-11-24T12:00:00Z",
	}).Error; err != nil {
		t.Fatalf("insert valid sender_triage_policies row failed: %v", err)
	}

	if err := gdb.Create(&SenderTriagePolicy{
		ID:             "pol-dup",
		SenderEmail:    "bca@bca.co.id",
		SignatureKey:   "sig-1",
		SubjectPattern: "internet transaction journal",
		BodyCue:        "transaction type: qris payment",
		Action:         "ignore",
		CreatedAtUtc:   "2026-11-24T12:00:00Z",
		UpdatedAtUtc:   "2026-11-24T12:00:00Z",
	}).Error; err == nil {
		t.Fatalf("expected UNIQUE (sender_email, signature_key) failure, got nil")
	}

	if err := gdb.Create(&SenderTriagePolicy{
		ID:             "pol-bad-action",
		SenderEmail:    "bca@bca.co.id",
		SignatureKey:   "sig-2",
		SubjectPattern: "internet transaction journal",
		Action:         "invalid_action",
		CreatedAtUtc:   "2026-11-24T12:00:00Z",
		UpdatedAtUtc:   "2026-11-24T12:00:00Z",
	}).Error; err == nil {
		t.Fatalf("expected CHECK constraint failure on invalid action, got nil")
	}

	if err := gdb.Exec(`
		INSERT INTO raw_emails (id, gmail_message_id, from_address, subject, cleaned_text, internal_date_ms, received_at_utc, status)
		VALUES ('e-1', 'gm-1', 'bca@bca.co.id', 'Subj', 'Body', 1000, '2026-11-24T12:00:00Z', 'non_transaction')
	`).Error; err != nil {
		t.Fatal(err)
	}
	if err := gdb.Exec(`
		INSERT INTO email_extractions (id, email_id, email_kind, extraction_model, raw_llm_json, triage_state)
		VALUES ('ext-bad', 'e-1', 'non_transaction', 'model', '{}', 'invalid_state')
	`).Error; err == nil {
		t.Fatalf("expected CHECK constraint failure on email_extractions.triage_state, got nil")
	}
}

func TestRunImmediateTx_CommitAndRollback(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "immediate-tx.db")
	gdb, err := OpenDatabase(dbPath, false)
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	sqlDB, err := gdb.DB()
	if err != nil {
		t.Fatal(err)
	}
	defer sqlDB.Close()

	err = RunImmediateTx(gdb, func(tx *gorm.DB) error {
		if err := tx.Create(&SenderTriagePolicy{
			ID:             "pol-commit",
			SenderEmail:    "alerts@bank.test",
			SignatureKey:   "sig-commit",
			SubjectPattern: "alert",
			BodyCue:        "",
			Action:         "admit",
			CreatedAtUtc:   "2026-11-24T12:00:00Z",
			UpdatedAtUtc:   "2026-11-24T12:00:00Z",
		}).Error; err != nil {
			return err
		}
		return tx.Model(&SenderTriagePolicy{}).Where("id = ?", "pol-commit").Updates(map[string]any{
			"body_cue": "updated cue",
		}).Error
	})
	if err != nil {
		t.Fatalf("RunImmediateTx commit path failed: %v", err)
	}

	var stored SenderTriagePolicy
	if err := gdb.First(&stored, "id = ?", "pol-commit").Error; err != nil {
		t.Fatalf("load committed policy: %v", err)
	}
	if stored.BodyCue != "updated cue" {
		t.Fatalf("expected body_cue 'updated cue', got %q", stored.BodyCue)
	}

	errRollback := RunImmediateTx(gdb, func(tx *gorm.DB) error {
		if err := tx.Create(&SenderTriagePolicy{
			ID:             "pol-rollback",
			SenderEmail:    "alerts@bank.test",
			SignatureKey:   "sig-rollback",
			SubjectPattern: "alert",
			Action:         "ignore",
			CreatedAtUtc:   "2026-11-24T12:00:00Z",
			UpdatedAtUtc:   "2026-11-24T12:00:00Z",
		}).Error; err != nil {
			return err
		}
		return os.ErrInvalid
	})
	if errRollback == nil {
		t.Fatalf("expected error from rollback RunImmediateTx")
	}

	var rollbackCount int64
	if err := gdb.Model(&SenderTriagePolicy{}).Where("id = ?", "pol-rollback").Count(&rollbackCount).Error; err != nil {
		t.Fatal(err)
	}
	if rollbackCount != 0 {
		t.Fatalf("expected rolled-back row count 0, got %d", rollbackCount)
	}
}

func TestOpenDatabase_MigratesV1RemoveMerchantPreservingForeignKeysAndDown(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "v1-upgrade.db")
	rawSQL, err := sql.Open("sqlite", dbPath+"?_pragma=foreign_keys(ON)")
	if err != nil {
		t.Fatal(err)
	}
	srcDriver, err := iofs.New(migrationsFS, "migrations")
	if err != nil {
		t.Fatal(err)
	}
	dbDriver, err := newSQLiteMigrateDriver(rawSQL)
	if err != nil {
		t.Fatal(err)
	}
	m, err := migrate.NewWithInstance("iofs", srcDriver, "sqlite", dbDriver)
	if err != nil {
		t.Fatal(err)
	}
	if err := m.Migrate(1); err != nil {
		t.Fatal(err)
	}

	seedStmts := []string{
		`INSERT INTO raw_emails (id, gmail_message_id, from_address, subject, cleaned_text, internal_date_ms, received_at_utc, status)
		 VALUES ('em-1', 'gm-1', 'alerts@bank.id', 'Coffee', 'Paid 100', 1000, '2026-11-23T00:00:00Z', 'extracted'),
		        ('em-2', 'gm-2', 'alerts@bank.id', 'Lunch', 'Paid 200', 2000, '2026-11-23T00:01:00Z', 'extracted')`,
		`INSERT INTO tags (id, name, normalized_name, created_at_utc) VALUES ('tag-1', 'Coffee', 'coffee', '2026-11-23T00:00:00Z')`,
		`INSERT INTO transactions (id, source_type, amount_minor, currency, occurred_at_utc, merchant, category_id, remark, remark_user_edited, created_at_utc, updated_at_utc)
		 VALUES ('tx-null', 'gmail', 100, 'USD', '2026-11-23T00:00:00Z', 'Coffee Shop', 'cat-food', NULL, 0, '2026-11-23T00:00:00Z', '2026-11-23T00:00:00Z'),
		        ('tx-blank', 'gmail', 150, 'USD', '2026-11-23T00:00:00Z', 'GrabFood', 'cat-food', '   ', 0, '2026-11-23T00:00:00Z', '2026-11-23T00:00:00Z'),
		        ('tx-empty-both', 'manual', 200, 'USD', '2026-11-23T00:00:00Z', '   ', 'cat-other', NULL, 0, '2026-11-23T00:00:00Z', '2026-11-23T00:00:00Z'),
		        ('tx-edited', 'gmail', 300, 'USD', '2026-11-23T00:00:00Z', 'Old Vendor', 'cat-dining-out', 'Custom Lunch', 1, '2026-11-23T00:00:00Z', '2026-11-23T00:00:00Z')`,
		`INSERT INTO transaction_sources (id, transaction_id, email_id, role, match_score, match_state)
		 VALUES ('src-1', 'tx-null', 'em-1', 'receipt', 1.0, 'single'),
		        ('src-2', 'tx-edited', 'em-2', 'receipt', 1.0, 'single')`,
		`INSERT INTO transaction_tags (transaction_id, tag_id, created_at_utc)
		 VALUES ('tx-null', 'tag-1', '2026-11-23T00:00:00Z'),
		        ('tx-edited', 'tag-1', '2026-11-23T00:00:00Z')`,
		`INSERT INTO transfer_requests (id, fingerprint, transaction_id) VALUES ('tr-1', 'fp-1', 'tx-edited')`,
	}
	for _, stmt := range seedStmts {
		if _, err := rawSQL.Exec(stmt); err != nil {
			t.Fatalf("seed v1 statement failed (%s): %v", stmt, err)
		}
	}
	_ = rawSQL.Close()

	gdb, err := OpenDatabase(dbPath, false)
	if err != nil {
		t.Fatalf("OpenDatabase v1->v2 failed: %v", err)
	}
	sqlDB, err := gdb.DB()
	if err != nil {
		t.Fatal(err)
	}

	var hasMerchant int
	if err := gdb.Raw(`SELECT COUNT(*) FROM pragma_table_info('transactions') WHERE name = 'merchant'`).Scan(&hasMerchant).Error; err != nil {
		t.Fatal(err)
	}
	if hasMerchant != 0 {
		t.Fatalf("expected merchant column to be dropped, found count=%d", hasMerchant)
	}

	var txs []Transaction
	if err := gdb.Order("id ASC").Find(&txs).Error; err != nil {
		t.Fatal(err)
	}
	gotRemarks := map[string]string{}
	for _, tx := range txs {
		gotRemarks[tx.ID] = tx.Remark
	}
	if gotRemarks["tx-null"] != "Coffee Shop" || gotRemarks["tx-blank"] != "GrabFood" || gotRemarks["tx-empty-both"] != "Unknown" || gotRemarks["tx-edited"] != "Custom Lunch" {
		t.Fatalf("unexpected backfilled remarks: %+v", gotRemarks)
	}

	var srcCount, tagCount, trCount int64
	if err := gdb.Raw(`SELECT COUNT(*) FROM transaction_sources`).Scan(&srcCount).Error; err != nil {
		t.Fatal(err)
	}
	if err := gdb.Raw(`SELECT COUNT(*) FROM transaction_tags`).Scan(&tagCount).Error; err != nil {
		t.Fatal(err)
	}
	if err := gdb.Raw(`SELECT COUNT(*) FROM transfer_requests WHERE transaction_id = 'tx-edited'`).Scan(&trCount).Error; err != nil {
		t.Fatal(err)
	}
	if srcCount != 2 || tagCount != 2 || trCount != 1 {
		t.Fatalf("expected child FK rows preserved (2, 2, 1), got (%d, %d, %d)", srcCount, tagCount, trCount)
	}

	var fkEnabled int
	if err := gdb.Raw(`PRAGMA foreign_keys`).Scan(&fkEnabled).Error; err != nil {
		t.Fatal(err)
	}
	if fkEnabled != 1 {
		t.Fatalf("expected PRAGMA foreign_keys = 1 after migration, got %d", fkEnabled)
	}
	var fkViolations int
	if err := gdb.Raw(`SELECT COUNT(*) FROM pragma_foreign_key_check`).Scan(&fkViolations).Error; err != nil {
		t.Fatal(err)
	}
	if fkViolations != 0 {
		t.Fatalf("expected 0 foreign key violations, got %d", fkViolations)
	}

	for _, idxName := range []string{
		"idx_transactions_occurred_reviewed",
		"idx_transactions_currency_occurred",
		"idx_transactions_category_occurred",
		"idx_transactions_page_order",
		"idx_transactions_account_movements",
		"idx_transactions_destination_movements",
		"idx_transactions_category_page",
		"idx_categories_name",
	} {
		var found string
		if err := gdb.Raw(`SELECT name FROM sqlite_master WHERE type = 'index' AND name = ?`, idxName).Scan(&found).Error; err != nil || found != idxName {
			t.Fatalf("expected recreated index %s, got %q (err=%v)", idxName, found, err)
		}
	}
	_ = sqlDB.Close()

	// Reopen idempotently.
	gdb2, err := OpenDatabase(dbPath, false)
	if err != nil {
		t.Fatalf("reopen v2 database failed: %v", err)
	}
	sqlDB2, err := gdb2.DB()
	if err != nil {
		t.Fatal(err)
	}

	srcDriver2, err := iofs.New(migrationsFS, "migrations")
	if err != nil {
		t.Fatal(err)
	}
	dbDriver2, err := newSQLiteMigrateDriver(sqlDB2)
	if err != nil {
		t.Fatal(err)
	}
	m2, err := migrate.NewWithInstance("iofs", srcDriver2, "sqlite", dbDriver2)
	if err != nil {
		t.Fatal(err)
	}
	if err := m2.Steps(-3); err != nil {
		t.Fatalf("down migrations v4->v1 failed: %v", err)
	}
	for _, idxName := range []string{
		"idx_transactions_page_order",
		"idx_transactions_account_movements",
		"idx_transactions_destination_movements",
		"idx_transactions_category_page",
		"idx_categories_name",
	} {
		var found string
		if err := gdb2.Raw(`SELECT name FROM sqlite_master WHERE type = 'index' AND name = ?`, idxName).Scan(&found).Error; err != nil {
			t.Fatalf("check dropped index %s after down: %v", idxName, err)
		}
		if found == idxName {
			t.Fatalf("expected index %s to be dropped after down migration to v1", idxName)
		}
	}
	var restoredMerchant string
	if err := gdb2.Raw(`SELECT merchant FROM transactions WHERE id = 'tx-edited'`).Scan(&restoredMerchant).Error; err != nil {
		t.Fatal(err)
	}
	if restoredMerchant != "Custom Lunch" {
		t.Fatalf("expected down migration merchant='Custom Lunch', got %q", restoredMerchant)
	}
	var downSrcCount int64
	if err := gdb2.Raw(`SELECT COUNT(*) FROM transaction_sources`).Scan(&downSrcCount).Error; err != nil || downSrcCount != 2 {
		t.Fatalf("expected down migration to preserve transaction_sources=2, got %d (err=%v)", downSrcCount, err)
	}
	_ = sqlDB2.Close()
}

func TestSQLiteMigrateDriver_RollsBackAndRestoresForeignKeysOnFailure(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "rollback.db")
	gdb, err := OpenDatabase(dbPath, false)
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	sqlDB, err := gdb.DB()
	if err != nil {
		t.Fatal(err)
	}
	defer sqlDB.Close()

	drv, err := newSQLiteMigrateDriver(sqlDB)
	if err != nil {
		t.Fatal(err)
	}

	assertForeignKeysOn := func(label string) {
		t.Helper()
		var fk int
		if err := gdb.Raw(`PRAGMA foreign_keys`).Scan(&fk).Error; err != nil || fk != 1 {
			t.Fatalf("%s: expected PRAGMA foreign_keys = 1, got %d (err=%v)", label, fk, err)
		}
	}

	// SQL failure inside Run rolls back partial DDL and restores PRAGMA foreign_keys = ON.
	sqlErr := drv.Run(strings.NewReader(`
		CREATE TABLE partial_should_rollback (id TEXT PRIMARY KEY);
		INVALID SQL SYNTAX;
	`))
	if sqlErr == nil {
		t.Fatalf("expected SQL syntax failure in Run")
	}
	var partialCount int
	if err := gdb.Raw(`SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'partial_should_rollback'`).Scan(&partialCount).Error; err != nil || partialCount != 0 {
		t.Fatalf("expected SQL error to roll back table creation, got count=%d err=%v", partialCount, err)
	}
	assertForeignKeysOn("after SQL error")

	// Orphan foreign key left by migration fails PRAGMA foreign_key_check, rolls back, and restores FK pragma.
	fkErr := drv.Run(strings.NewReader(`
		INSERT INTO tags (id, name, normalized_name, created_at_utc) VALUES ('tag-orphan-test', 'OrphanTag', 'orphantag', '2026-11-28T00:00:00Z');
		INSERT INTO transaction_tags (transaction_id, tag_id, created_at_utc) VALUES ('missing-tx', 'tag-orphan-test', '2026-11-28T00:00:00Z');
	`))
	if fkErr == nil || !strings.Contains(fkErr.Error(), "foreign key violation") {
		t.Fatalf("expected foreign key violation error from Run, got %v", fkErr)
	}
	var tagCount int
	if err := gdb.Raw(`SELECT COUNT(*) FROM tags WHERE id = 'tag-orphan-test'`).Scan(&tagCount).Error; err != nil || tagCount != 0 {
		t.Fatalf("expected FK failure to roll back inserted tag, got count=%d err=%v", tagCount, err)
	}
	assertForeignKeysOn("after FK violation")
}
