package domain

import (
	"fmt"
	"math/rand"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"gorm.io/gorm"

	"portspendernote/internal/db"
)

const (
	scaledTxCount       = 50000
	scaledEmailCount    = 60000
	scaledAccountCount  = 8
	scaledCategoryExtra = 12
	scaledTagCount      = 40
	scaledGhostCount    = 5000
	scaledIgnoredCount  = 5000
)

var (
	scaledOnce sync.Once
	scaledDB   *gorm.DB
	scaledErr  error
	scaledDir  string
)

// scaledTestDB seeds one deterministic scaled database per test process and
// shares it across the benchmark and query-plan tests. The queries exercised
// against it are read-only, so sharing is safe.
func scaledTestDB(t testing.TB) *gorm.DB {
	t.Helper()
	scaledOnce.Do(func() {
		dir, err := os.MkdirTemp("", "spender-scaled-*")
		if err != nil {
			scaledErr = err
			return
		}
		scaledDir = dir
		gdb, err := db.OpenDatabase(filepath.Join(dir, "spender.db"), false)
		if err != nil {
			scaledErr = err
			return
		}
		scaledErr = seedScaledSQLiteDB(gdb)
		scaledDB = gdb
	})
	if scaledErr != nil {
		t.Fatalf("seed scaled db: %v", scaledErr)
	}
	return scaledDB
}

func scaledMonthStart(i int) time.Time {
	// 50,000 transactions spread over 24 months: 2024-01 .. 2025-12.
	return time.Date(2024, time.January, 1+i, 0, 0, 0, 0, time.UTC)
}

func seedScaledSQLiteDB(gdb *gorm.DB) error {
	sqlDB, err := gdb.DB()
	if err != nil {
		return err
	}
	rng := rand.New(rand.NewSource(42))

	if err := gdb.Exec(`UPDATE app_settings SET timezone = 'Asia/Jakarta', currency = 'IDR' WHERE id = 1`).Error; err != nil {
		return err
	}

	// The fixture is throwaway: relax durability during the bulk seed, then
	// restore WAL before ANALYZE so the seeded file matches production shape.
	if _, err := sqlDB.Exec(`PRAGMA journal_mode = MEMORY; PRAGMA synchronous = OFF`); err != nil {
		return err
	}
	tx, err := sqlDB.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback() //nolint:errcheck

	acctStmt, err := tx.Prepare(`INSERT INTO accounts (id, name, type, currency, initial_balance_minor, initial_balance_as_of_utc, statement_day, status, created_at_utc) VALUES (?, ?, ?, ?, ?, ?, ?, 'confirmed', ?)`)
	if err != nil {
		return err
	}
	acctIDs := make([]string, scaledAccountCount)
	acctTypes := []string{"credit_card", "debit_card", "digital_wallet", "credit_card", "debit_card", "digital_wallet", "debit_card", "credit_card"}
	for i := 0; i < scaledAccountCount; i++ {
		id := fmt.Sprintf("acct-%d", i)
		acctIDs[i] = id
		cur := "IDR"
		if i == 7 {
			cur = "USD"
		}
		var stmtDay any
		if acctTypes[i] == "credit_card" {
			stmtDay = 25
		}
		initBal := int64(100000000)
		if _, err := acctStmt.Exec(id, fmt.Sprintf("Account %d", i), acctTypes[i], cur, initBal, "2024-01-01T00:00:00Z", stmtDay, "2024-01-01T00:00:00Z"); err != nil {
			return fmt.Errorf("insert account %s: %w", id, err)
		}
	}
	acctStmt.Close()

	// Extra categories beyond the 13 seeded by migration (25 total).
	catIDs := []string{"cat-housing", "cat-bills-utilities", "cat-food", "cat-dining-out", "cat-entertainment", "cat-shopping", "cat-groceries", "cat-personal-care", "cat-health", "cat-education", "cat-transport", "cat-travel", "cat-other"}
	for i := 0; i < scaledCategoryExtra; i++ {
		id := fmt.Sprintf("cat-extra-%02d", i)
		catIDs = append(catIDs, id)
		if _, err := tx.Exec(`INSERT INTO categories (id, name, normalized_name, icon, is_system, sort_order, created_at_utc) VALUES (?, ?, ?, 'Tag', 0, ?, '2024-01-01T00:00:00Z')`, id, fmt.Sprintf("Extra %02d", i), fmt.Sprintf("extra %02d", i), 100+i); err != nil {
			return fmt.Errorf("insert category %s: %w", id, err)
		}
	}

	tagIDs := make([]string, scaledTagCount)
	tagStmt, err := tx.Prepare(`INSERT INTO tags (id, name, normalized_name, created_at_utc) VALUES (?, ?, ?, '2024-01-01T00:00:00Z')`)
	if err != nil {
		return err
	}
	for i := 0; i < scaledTagCount; i++ {
		id := fmt.Sprintf("tag-%02d", i)
		tagIDs[i] = id
		if _, err := tagStmt.Exec(id, fmt.Sprintf("Tag%02d", i), fmt.Sprintf("tag%02d", i)); err != nil {
			return fmt.Errorf("insert tag %s: %w", id, err)
		}
	}
	tagStmt.Close()

	// Senders for the triage rows; half carry a default account so account
	// matching has both hits and misses.
	senderIDs := make([]string, 20)
	for i := 0; i < 20; i++ {
		id := fmt.Sprintf("sender-%02d", i)
		senderIDs[i] = id
		var defAcct any
		if i%2 == 0 {
			defAcct = acctIDs[i%scaledAccountCount]
		}
		if _, err := tx.Exec(`INSERT INTO senders (id, email, role_hint, default_account_id, enabled, backfill_from_utc) VALUES (?, ?, 'auto', ?, 1, '2024-01-01T00:00:00Z')`, id, fmt.Sprintf("sender%02d@bank.test", i), defAcct); err != nil {
			return fmt.Errorf("insert sender %s: %w", id, err)
		}
	}

	// Reconciliations: 20 per account.
	recStmt, err := tx.Prepare(`INSERT INTO account_reconciliations (id, account_id, currency, computed_balance_minor, actual_balance_minor, adjustment_minor, note, recorded_at_utc) VALUES (?, ?, 'IDR', 100000000, 100000000, 0, NULL, ?)`)
	if err != nil {
		return err
	}
	for a := 0; a < scaledAccountCount; a++ {
		for rIdx := 0; rIdx < 20; rIdx++ {
			at := scaledMonthStart(rIdx % 24).Add(time.Duration(rIdx*36) * time.Hour)
			if _, err := recStmt.Exec(fmt.Sprintf("rec-%d-%02d", a, rIdx), acctIDs[a], ToUtcIsoSeconds(at)); err != nil {
				return fmt.Errorf("insert reconciliation: %w", err)
			}
		}
	}
	recStmt.Close()

	merchants := make([]string, 200)
	for i := range merchants {
		merchants[i] = fmt.Sprintf("Merchant %03d Coffee Shop", i)
	}

	emailStmt, err := tx.Prepare(`INSERT INTO raw_emails (id, gmail_message_id, sender_id, from_address, subject, cleaned_text, internal_date_ms, received_at_utc, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
	if err != nil {
		return err
	}
	extStmt, err := tx.Prepare(`INSERT INTO email_extractions (id, email_id, email_kind, amount_minor, currency, occurred_at_utc, merchant_raw, category, payment_method_raw, llm_account_id, extraction_model, raw_llm_json, triage_state, triage_signature_key, triage_subject_pattern, triage_body_cue) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '{}', ?, ?, ?, ?)`)
	if err != nil {
		return err
	}
	txStmt, err := tx.Prepare(`INSERT INTO transactions (id, source_type, account_id, amount_minor, currency, occurred_at_utc, category_id, remark, created_at_utc, updated_at_utc, kind, destination_account_id, destination_amount_minor, destination_currency) VALUES (?, 'gmail', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
	if err != nil {
		return err
	}
	srcStmt, err := tx.Prepare(`INSERT INTO transaction_sources (id, transaction_id, email_id, role, match_score, match_state) VALUES (?, ?, ?, 'receipt', 1.0, 'single')`)
	if err != nil {
		return err
	}
	ttStmt, err := tx.Prepare(`INSERT INTO transaction_tags (transaction_id, tag_id, created_at_utc) VALUES (?, ?, '2024-01-01T00:00:00Z')`)
	if err != nil {
		return err
	}

	base := time.Date(2024, 1, 1, 0, 0, 0, 0, time.UTC)
	totalSpanMinutes := 24 * 30 * 24 * 60
	for i := 0; i < scaledTxCount; i++ {
		occurred := base.Add(time.Duration(rng.Intn(totalSpanMinutes)) * time.Minute)
		occurredStr := ToUtcIsoSeconds(occurred)
		createdStr := ToUtcIsoSeconds(occurred.Add(time.Duration(rng.Intn(600)) * time.Second))
		acctIdx := rng.Intn(scaledAccountCount)
		catID := catIDs[rng.Intn(len(catIDs))]
		remark := merchants[rng.Intn(len(merchants))]
		amount := int64(1000 + rng.Intn(500000))
		cur := "IDR"
		if rng.Intn(20) == 0 {
			cur = "USD"
		}
		kind := "expense"
		if r := rng.Intn(10); r == 0 {
			kind = "income"
		}
		txID := fmt.Sprintf("tx-%06d", i)
		emailID := fmt.Sprintf("em-%06d", i)

		var destAcct, destAmt, destCur any
		if i%20 == 19 {
			// Transfer between two distinct IDR accounts.
			kind = "transfer"
			destIdx := (acctIdx + 1) % 7 // accounts 0..6 are IDR
			if acctIdx == 6 {
				destIdx = 0
			}
			if acctIdx == 7 {
				acctIdx = 0
			}
			cur = "IDR"
			destAcct = acctIDs[destIdx]
			destAmt = amount
			destCur = "IDR"
		}

		if _, err := emailStmt.Exec(emailID, fmt.Sprintf("gm-%06d", i), senderIDs[rng.Intn(len(senderIDs))], fmt.Sprintf("sender%02d@bank.test", rng.Intn(20)), "Statement "+remark, "Charge "+remark, occurred.UnixMilli(), occurredStr, "extracted"); err != nil {
			return fmt.Errorf("insert raw_email %s: %w", emailID, err)
		}
		if _, err := extStmt.Exec("ext-"+emailID, emailID, "receipt", amount, cur, occurredStr, remark, "Food", "Card", acctIDs[acctIdx], "model", nil, "sig-"+remark, "Statement", "charge"); err != nil {
			return fmt.Errorf("insert extraction %s: %w", emailID, err)
		}
		if _, err := txStmt.Exec(txID, acctIDs[acctIdx], amount, cur, occurredStr, catID, remark, createdStr, createdStr, kind, destAcct, destAmt, destCur); err != nil {
			return fmt.Errorf("insert transaction %s: %w", txID, err)
		}
		if _, err := srcStmt.Exec("src-"+txID, txID, emailID); err != nil {
			return fmt.Errorf("insert transaction_source %s: %w", txID, err)
		}
		if rng.Intn(10) < 7 {
			if _, err := ttStmt.Exec(txID, tagIDs[rng.Intn(scaledTagCount)]); err != nil {
				return fmt.Errorf("insert transaction_tag %s: %w", txID, err)
			}
		}
	}

	// Extra 10,000 non-transaction emails: 5,000 skipped drafts (ghost) and
	// 5,000 ignored, exercising both triage read paths.
	for i := 0; i < scaledGhostCount+scaledIgnoredCount; i++ {
		occurred := base.Add(time.Duration(rng.Intn(totalSpanMinutes)) * time.Minute)
		occurredStr := ToUtcIsoSeconds(occurred)
		idx := scaledTxCount + i
		emailID := fmt.Sprintf("em-%06d", idx)
		remark := merchants[rng.Intn(len(merchants))]
		state := string(TriageStateSkippedDraft)
		kind := "card_charge"
		if i >= scaledGhostCount {
			state = string(TriageStateIgnored)
			kind = "non_transaction"
		}
		amount := int64(1000 + rng.Intn(500000))
		if _, err := emailStmt.Exec(emailID, fmt.Sprintf("gm-%06d", idx), senderIDs[rng.Intn(len(senderIDs))], fmt.Sprintf("sender%02d@bank.test", rng.Intn(20)), "Promo "+remark, "Body "+remark, occurred.UnixMilli(), occurredStr, "non_transaction"); err != nil {
			return fmt.Errorf("insert triage raw_email %s: %w", emailID, err)
		}
		if _, err := extStmt.Exec("ext-"+emailID, emailID, kind, amount, "IDR", occurredStr, remark, "Food", "Card", acctIDs[rng.Intn(scaledAccountCount)], "model", state, "sig-"+remark, "Promo", "body cue"); err != nil {
			return fmt.Errorf("insert triage extraction %s: %w", emailID, err)
		}
	}
	emailStmt.Close()
	extStmt.Close()
	txStmt.Close()
	srcStmt.Close()
	ttStmt.Close()

	if err := tx.Commit(); err != nil {
		return err
	}
	if _, err := sqlDB.Exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL`); err != nil {
		return fmt.Errorf("restore pragmas: %w", err)
	}
	if _, err := sqlDB.Exec(`ANALYZE`); err != nil {
		return fmt.Errorf("analyze: %w", err)
	}
	return nil
}

func TestScaledFixtureSeedCounts(t *testing.T) {
	gdb := scaledTestDB(t)
	for table, want := range map[string]int64{
		"transactions":        scaledTxCount,
		"raw_emails":          scaledEmailCount,
		"accounts":            scaledAccountCount,
		"transaction_sources": scaledTxCount,
	} {
		var got int64
		if err := gdb.Raw(`SELECT COUNT(*) FROM ` + table).Scan(&got).Error; err != nil {
			t.Fatalf("count %s: %v", table, err)
		}
		if got != want {
			t.Errorf("%s count = %d, want %d", table, got, want)
		}
	}
	var fkViolations int
	if err := gdb.Raw(`PRAGMA foreign_key_check`).Scan(&fkViolations).Error; err != nil {
		t.Fatal(err)
	}
	if fkViolations != 0 {
		t.Errorf("foreign key violations = %d, want 0", fkViolations)
	}
}

func TestMain(m *testing.M) {
	code := m.Run()
	if scaledDB != nil {
		if sqlDB, err := scaledDB.DB(); err == nil {
			_ = sqlDB.Close()
		}
	}
	if scaledDir != "" {
		_ = os.RemoveAll(scaledDir)
	}
	os.Exit(code)
}
