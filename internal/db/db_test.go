package db

import (
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	_ "github.com/glebarez/sqlite"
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
	if s.ThousandSeparator != "," {
		t.Fatalf("expected thousand_separator=',', got %q", s.ThousandSeparator)
	}
	if s.DecimalSeparator != "." {
		t.Fatalf("expected decimal_separator='.', got %q", s.DecimalSeparator)
	}

	var mig struct {
		Version int  `gorm:"column:version"`
		Dirty   bool `gorm:"column:dirty"`
	}
	if err := gdb.Raw(`SELECT version, dirty FROM schema_migrations`).Scan(&mig).Error; err != nil {
		t.Fatalf("read schema_migrations: %v", err)
	}
	if mig.Version != 6 || mig.Dirty {
		t.Fatalf("expected schema_migrations version=6 dirty=false, got version=%d dirty=%v", mig.Version, mig.Dirty)
	}

	for _, idxName := range []string{
		"idx_transactions_occurred_reviewed",
		"idx_transactions_currency_occurred",
		"idx_transactions_category_occurred",
		"idx_raw_emails_sender_date",
		"idx_raw_emails_status_date",
		"idx_sync_runs_single_running",
		"idx_transaction_sources_tx",
		"idx_transaction_tags_tag",
		"idx_email_extractions_triage_state_occurred",
		"idx_email_extractions_triage_signature_state",
		"idx_transactions_page_order",
		"idx_transactions_account_movements",
		"idx_transactions_destination_movements",
		"idx_transactions_category_page",
		"idx_account_reconciliations_acct_time",
		"idx_assistant_threads_updated",
		"idx_assistant_messages_thread_created",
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

	var idxCount int
	if err := gdb.Raw(`SELECT COUNT(*) FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%'`).Scan(&idxCount).Error; err != nil {
		t.Fatalf("count baseline indexes: %v", err)
	}
	if idxCount != 18 {
		t.Fatalf("expected exactly 18 baseline indexes, got %d", idxCount)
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
	path := filepath.Join(t.TempDir(), "cashnote.db")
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

func TestOpenDatabase_RejectsLegacyStampWithoutDirtying(t *testing.T) {
	path := filepath.Join(t.TempDir(), "cashnote.db")
	gdb, err := OpenDatabase(path, false)
	if err != nil {
		t.Fatal(err)
	}
	sqlDB, err := gdb.DB()
	if err != nil {
		t.Fatal(err)
	}
	defer sqlDB.Close()
	// Stage a final-schema database carrying a pre-squash v4 stamp, as a
	// restored rollback copy would. The guard must refuse cleanly and
	// leave the stamp untouched instead of misapplying baseline
	// migrations and wedging it dirty.
	if err := gdb.Exec("UPDATE schema_migrations SET version = 4").Error; err != nil {
		t.Fatal(err)
	}

	if _, err := OpenDatabase(path, false); err == nil || !strings.Contains(err.Error(), "predates the squashed baseline") {
		t.Fatalf("expected a legacy-stamp refusal, got %v", err)
	}
	var mig struct {
		Version int  `gorm:"column:version"`
		Dirty   bool `gorm:"column:dirty"`
	}
	if err := gdb.Raw(`SELECT version, dirty FROM schema_migrations`).Scan(&mig).Error; err != nil {
		t.Fatalf("read schema_migrations after refusal: %v", err)
	}
	if mig.Version != 4 || mig.Dirty {
		t.Fatalf("legacy stamp changed after refusal: version=%d dirty=%v", mig.Version, mig.Dirty)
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

func TestResolveDatabasePath(t *testing.T) {
	cases := []struct {
		env     string
		want    string
		fromEnv bool
	}{
		{"", "data/cashnote.db", false},
		{"   ", "data/cashnote.db", false},
		{"data/custom.db", "data/custom.db", true},
		{"  data/custom.db  ", "data/custom.db", true},
	}
	for _, tc := range cases {
		got, fromEnv := resolveDatabasePath(tc.env)
		if got != tc.want || fromEnv != tc.fromEnv {
			t.Errorf("resolveDatabasePath(%q) = %q, %v; want %q, %v", tc.env, got, fromEnv, tc.want, tc.fromEnv)
		}
	}
}

func TestLegacyDatabaseWarning(t *testing.T) {
	if got := legacyDatabaseWarning("data/cashnote.db", false, false); got != "" {
		t.Errorf("no legacy file: expected no warning, got %q", got)
	}
	if got := legacyDatabaseWarning("data/spender.db", true, true); got != "" {
		t.Errorf("legacy path itself opened: expected no warning, got %q", got)
	}
	got := legacyDatabaseWarning("data/cashnote.db", false, true)
	if !strings.Contains(got, "opened new database") || !strings.Contains(got, "data/cashnote.db") || !strings.Contains(got, "data/spender.db") || !strings.Contains(got, "DATABASE_PATH=data/spender.db") {
		t.Errorf("new target: warning must claim new and name both files and the escape hatch, got %q", got)
	}
	// Established-but-still-empty target: neutral wording, no "new database" claim.
	got = legacyDatabaseWarning("data/cashnote.db", true, true)
	if !strings.Contains(got, "using database at data/cashnote.db") || strings.Contains(got, "opened new database") {
		t.Errorf("established target: expected neutral wording, got %q", got)
	}
}

func TestShouldWarnLegacyDatabase(t *testing.T) {
	cases := []struct {
		name           string
		path           string
		legacyExists   bool
		targetPreExist bool
		txCount        int64
		want           bool
	}{
		{"default, legacy, new target", "data/cashnote.db", true, false, 0, true},
		{"default, legacy, established empty", "data/cashnote.db", true, true, 0, true},
		{"default, legacy, established with data", "data/cashnote.db", true, true, 5, false},
		{"default, no legacy", "data/cashnote.db", false, false, 0, false},
		{"legacy path itself", "data/spender.db", true, true, 3, false},
		{"custom path", "data/custom.db", true, false, 0, false},
		{"explicit default spelling", "./data/cashnote.db", true, false, 0, true},
	}
	for _, tc := range cases {
		if got := shouldWarnLegacyDatabase(tc.path, tc.legacyExists, tc.targetPreExist, tc.txCount); got != tc.want {
			t.Errorf("%s: shouldWarnLegacyDatabase = %v, want %v", tc.name, got, tc.want)
		}
	}
}

func TestWarnLegacyDatabase_RealTempFiles(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)
	if err := os.MkdirAll("data", 0o700); err != nil {
		t.Fatal(err)
	}
	sentinel := []byte("sentinel-legacy-bytes")
	if err := os.WriteFile("data/spender.db", sentinel, 0o600); err != nil {
		t.Fatal(err)
	}
	gdb, err := OpenDatabase("data/cashnote.db", false)
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		sqlDB, _ := gdb.DB()
		_ = sqlDB.Close()
	}()

	var buf strings.Builder
	warnLegacyDatabase(&buf, gdb, "data/cashnote.db", false)
	got := buf.String()
	if !strings.Contains(got, "data/cashnote.db") || !strings.Contains(got, "data/spender.db") || !strings.Contains(got, "DATABASE_PATH=data/spender.db") {
		t.Errorf("expected warning naming both files and escape hatch, got %q", got)
	}
	after, err := os.ReadFile("data/spender.db")
	if err != nil {
		t.Fatal(err)
	}
	if string(after) != string(sentinel) {
		t.Errorf("legacy file must be untouched, got %q", after)
	}
}

func TestOpenDatabase_UpgradeV5ToV6NumberSeparators(t *testing.T) {
	path := filepath.Join(t.TempDir(), "upgrade-v5.db")
	gdb, err := OpenDatabase(path, false)
	if err != nil {
		t.Fatalf("seed db: %v", err)
	}
	if err := gdb.Exec(`UPDATE app_settings SET country_code = 'ID', timezone = 'Asia/Jakarta', currency = 'IDR' WHERE id = 1`).Error; err != nil {
		t.Fatalf("seed locale: %v", err)
	}
	if err := gdb.Exec(`ALTER TABLE app_settings DROP COLUMN thousand_separator`).Error; err != nil {
		t.Fatalf("drop thousand_separator: %v", err)
	}
	if err := gdb.Exec(`ALTER TABLE app_settings DROP COLUMN decimal_separator`).Error; err != nil {
		t.Fatalf("drop decimal_separator: %v", err)
	}
	if err := gdb.Exec(`UPDATE schema_migrations SET version = 5, dirty = 0`).Error; err != nil {
		t.Fatalf("stamp v5: %v", err)
	}
	sqlDB, _ := gdb.DB()
	_ = sqlDB.Close()

	upgraded, err := OpenDatabase(path, false)
	if err != nil {
		t.Fatalf("upgrade v5 -> v6: %v", err)
	}
	var s AppSetting
	if err := upgraded.First(&s, 1).Error; err != nil {
		t.Fatalf("load upgraded app_settings: %v", err)
	}
	if s.CountryCode == nil || *s.CountryCode != "ID" || s.Currency == nil || *s.Currency != "IDR" {
		t.Fatalf("existing locale fields were not preserved: %+v", s)
	}
	if s.ThousandSeparator != "," || s.DecimalSeparator != "." {
		t.Fatalf("expected default separators ',' and '.', got %q and %q", s.ThousandSeparator, s.DecimalSeparator)
	}
	sqlDB2, _ := upgraded.DB()
	_ = sqlDB2.Close()

	reopened, err := OpenDatabase(path, false)
	if err != nil {
		t.Fatalf("idempotent reopen at v6: %v", err)
	}
	sqlDB3, _ := reopened.DB()
	_ = sqlDB3.Close()
}
