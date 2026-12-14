package route

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"

	"gorm.io/gorm"

	"cashnote/internal/db"
	"cashnote/internal/domain"
)

// httpx.WithDB resolves the database through the db.GetDB() singleton, which
// reads DATABASE_PATH once. Point it at a throwaway file before any test runs
// so POST handlers exercise the real HTTP -> domain path against a test DB.
func TestMain(m *testing.M) {
	dir, err := os.MkdirTemp("", "bulk-route-test-")
	if err != nil {
		panic(err)
	}
	os.Setenv("DATABASE_PATH", filepath.Join(dir, "cashnote.db"))
	gdb, err := db.GetDB()
	if err != nil {
		panic(err)
	}
	if err := gdb.Model(&db.AppSetting{}).Where("id = 1").Updates(map[string]any{
		"country_code": "ID",
		"timezone":     "Asia/Jakarta",
		"currency":     "IDR",
	}).Error; err != nil {
		panic(err)
	}
	code := m.Run()
	os.RemoveAll(dir)
	os.Exit(code)
}

func testDB(t *testing.T) *gorm.DB {
	t.Helper()
	gdb, err := db.GetDB()
	if err != nil {
		t.Fatalf("GetDB: %v", err)
	}
	return gdb
}

var seedSeq atomic.Int64

func seedExpense(t *testing.T, gdb *gorm.DB) (txID, accountID, tagID string) {
	t.Helper()
	name := strings.Map(func(r rune) rune {
		switch {
		case r >= 'a' && r <= 'z', r >= 'A' && r <= 'Z', r >= '0' && r <= '9', r == '-', r == '_':
			return r
		default:
			return '-'
		}
	}, t.Name())
	suffix := fmt.Sprintf("%s-%d", name, seedSeq.Add(1))
	accountID = "bulk-http-" + suffix + "-acct"
	if err := gdb.Create(&db.Account{
		ID:                    accountID,
		Name:                  "Card " + suffix,
		Type:                  "credit_card",
		Currency:              "IDR",
		InitialBalanceAsOfUtc: "2026-01-01T00:00:00Z",
		Status:                "confirmed",
		CreatedAtUtc:          "2026-01-01T00:00:00Z",
	}).Error; err != nil {
		t.Fatalf("seed account: %v", err)
	}
	emailID := "bulk-http-" + suffix + "-email"
	if err := gdb.Create(&db.RawEmail{
		ID:             emailID,
		GmailMessageID: "gmail-" + emailID,
		FromAddress:    "alerts@bank.test",
		Subject:        "Transaction alert " + suffix,
		CleanedText:    "Paid merchant",
		InternalDateMs: 1795252000000,
		ReceivedAtUtc:  "2026-11-21T09:00:00Z",
		Status:         "extracted",
	}).Error; err != nil {
		t.Fatalf("seed email: %v", err)
	}
	txID, err := domain.SaveExtractedTransaction(gdb, domain.ExtractedTransactionInput{
		EmailID: emailID, EmailKind: "receipt", AmountMinor: 20000, Currency: "IDR",
		OccurredAtUtc: "2026-11-21T09:00:00Z", MerchantRaw: "Shop", Category: "Food",
		ResolvedAccountID: &accountID,
	})
	if err != nil {
		t.Fatalf("seed transaction: %v", err)
	}
	tagID = "bulk-http-" + suffix + "-tag"
	if err := gdb.Create(&db.Tag{
		ID:             tagID,
		Name:           "Tag " + suffix,
		NormalizedName: "tag " + suffix,
		CreatedAtUtc:   "2026-01-01T00:00:00Z",
	}).Error; err != nil {
		t.Fatalf("seed tag: %v", err)
	}
	if err := gdb.Create(&db.TransactionTag{
		TransactionID: txID,
		TagID:         tagID,
		CreatedAtUtc:  "2026-01-01T00:00:00Z",
	}).Error; err != nil {
		t.Fatalf("seed transaction tag: %v", err)
	}
	return txID, accountID, tagID
}

func postBulk(t *testing.T, body string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/api/transactions/bulk", strings.NewReader(body))
	rec := httptest.NewRecorder()
	POST(rec, req)
	return rec
}

func loadTx(t *testing.T, gdb *gorm.DB, id string) db.Transaction {
	t.Helper()
	var tx db.Transaction
	if err := gdb.Where("id = ?", id).First(&tx).Error; err != nil {
		t.Fatalf("load tx %s: %v", id, err)
	}
	return tx
}

func txTagIDs(t *testing.T, gdb *gorm.DB, txID string) []string {
	t.Helper()
	var ids []string
	if err := gdb.Model(&db.TransactionTag{}).Where("transaction_id = ?", txID).Order("tag_id ASC").Pluck("tag_id", &ids).Error; err != nil {
		t.Fatalf("load tags for %s: %v", txID, err)
	}
	return ids
}

func requireStatus(t *testing.T, rec *httptest.ResponseRecorder, want int) {
	t.Helper()
	if rec.Code != want {
		t.Fatalf("status = %d, want %d; body=%s", rec.Code, want, rec.Body.String())
	}
}

func TestPOSTBulkPresenceDecoding(t *testing.T) {
	gdb := testDB(t)

	t.Run("omitted account_id and tag_ids leave both unchanged", func(t *testing.T) {
		txID, accountID, tagID := seedExpense(t, gdb)
		rec := postBulk(t, fmt.Sprintf(`{"transactionIds":[%q],"markReviewed":true}`, txID))
		requireStatus(t, rec, http.StatusOK)
		row := loadTx(t, gdb, txID)
		if row.AccountID == nil || *row.AccountID != accountID {
			t.Fatalf("account_id = %v, want %s (unchanged)", row.AccountID, accountID)
		}
		if row.Reviewed != 1 {
			t.Fatalf("reviewed = %d, want 1 (markReviewed applied)", row.Reviewed)
		}
		if got := txTagIDs(t, gdb, txID); len(got) != 1 || got[0] != tagID {
			t.Fatalf("tag_ids = %v, want [%s] (unchanged)", got, tagID)
		}
	})

	t.Run("account_id null clears account and leaves tags", func(t *testing.T) {
		txID, _, tagID := seedExpense(t, gdb)
		rec := postBulk(t, fmt.Sprintf(`{"transactionIds":[%q],"account_id":null}`, txID))
		requireStatus(t, rec, http.StatusOK)
		row := loadTx(t, gdb, txID)
		if row.AccountID != nil {
			t.Fatalf("account_id = %v, want nil (cleared by explicit null)", *row.AccountID)
		}
		if got := txTagIDs(t, gdb, txID); len(got) != 1 || got[0] != tagID {
			t.Fatalf("tag_ids = %v, want [%s] (unchanged)", got, tagID)
		}
	})

	t.Run("tag_ids empty array clears tags and leaves account", func(t *testing.T) {
		txID, accountID, _ := seedExpense(t, gdb)
		rec := postBulk(t, fmt.Sprintf(`{"transactionIds":[%q],"tag_ids":[]}`, txID))
		requireStatus(t, rec, http.StatusOK)
		row := loadTx(t, gdb, txID)
		if row.AccountID == nil || *row.AccountID != accountID {
			t.Fatalf("account_id = %v, want %s (unchanged)", row.AccountID, accountID)
		}
		if got := txTagIDs(t, gdb, txID); len(got) != 0 {
			t.Fatalf("tag_ids = %v, want [] (cleared)", got)
		}
	})

	t.Run("tag_ids null is rejected with 400 and leaves row unchanged", func(t *testing.T) {
		txID, accountID, tagID := seedExpense(t, gdb)
		rec := postBulk(t, fmt.Sprintf(`{"transactionIds":[%q],"tag_ids":null}`, txID))
		requireStatus(t, rec, http.StatusBadRequest)
		if !strings.Contains(rec.Body.String(), "tag_ids must be an array") {
			t.Fatalf("body = %s, want tag_ids array error", rec.Body.String())
		}
		row := loadTx(t, gdb, txID)
		if row.AccountID == nil || *row.AccountID != accountID {
			t.Fatalf("account_id = %v, want %s (unchanged after 400)", row.AccountID, accountID)
		}
		if got := txTagIDs(t, gdb, txID); len(got) != 1 || got[0] != tagID {
			t.Fatalf("tag_ids = %v, want [%s] (unchanged after 400)", got, tagID)
		}
	})
}
