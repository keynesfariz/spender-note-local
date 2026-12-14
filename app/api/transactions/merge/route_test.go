package route

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"gorm.io/gorm"

	"cashnote/internal/db"
	"cashnote/internal/domain"
)

// httpx.WithDB resolves the database through the db.GetDB() singleton, which
// reads DATABASE_PATH once. Point it at a throwaway file before any test runs
// so POST handlers exercise the real HTTP -> domain path against a test DB.
func TestMain(m *testing.M) {
	dir, err := os.MkdirTemp("", "merge-route-test-")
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

func seedAccount(t *testing.T, gdb *gorm.DB, id string) string {
	t.Helper()
	if err := gdb.Create(&db.Account{
		ID:                    id,
		Name:                  "Card " + id,
		Type:                  "credit_card",
		Currency:              "IDR",
		InitialBalanceAsOfUtc: "2026-01-01T00:00:00Z",
		Status:                "confirmed",
		CreatedAtUtc:          "2026-01-01T00:00:00Z",
	}).Error; err != nil {
		t.Fatalf("seed account %s: %v", id, err)
	}
	return id
}

// seedExpense creates one expense on accountID. Two expenses seeded with the
// same email suffix sequence share amount/currency, as duplicate merge requires.
func seedExpense(t *testing.T, gdb *gorm.DB, emailID string, accountID *string) string {
	t.Helper()
	if err := gdb.Create(&db.RawEmail{
		ID:             emailID,
		GmailMessageID: "gmail-" + emailID,
		FromAddress:    "alerts@bank.test",
		Subject:        "Transaction alert " + emailID,
		CleanedText:    "Paid merchant",
		InternalDateMs: 1795253000000,
		ReceivedAtUtc:  "2026-11-21T10:00:00Z",
		Status:         "extracted",
	}).Error; err != nil {
		t.Fatalf("seed email %s: %v", emailID, err)
	}
	id, err := domain.SaveExtractedTransaction(gdb, domain.ExtractedTransactionInput{
		EmailID: emailID, EmailKind: "receipt", AmountMinor: 20000, Currency: "IDR",
		OccurredAtUtc: "2026-11-21T10:00:00Z", MerchantRaw: "Shop", Category: "Food",
		ResolvedAccountID: accountID,
	})
	if err != nil {
		t.Fatalf("seed expense %s: %v", emailID, err)
	}
	return id
}

func postMerge(t *testing.T, body string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/api/transactions/merge", strings.NewReader(body))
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

func TestPOSTDuplicateMergeAccountPresenceDecoding(t *testing.T) {
	gdb := testDB(t)

	t.Run("absent account_id keeps survivor account", func(t *testing.T) {
		keepAcct := seedAccount(t, gdb, "merge-http-absent-keep-acct")
		dropAcct := seedAccount(t, gdb, "merge-http-absent-drop-acct")
		keepID := seedExpense(t, gdb, "merge-http-absent-e1", &keepAcct)
		dropID := seedExpense(t, gdb, "merge-http-absent-e2", &dropAcct)

		rec := postMerge(t, fmt.Sprintf(
			`{"mode":"duplicate","keepTransactionId":%q,"dropTransactionId":%q}`,
			keepID, dropID))
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want %d; body=%s", rec.Code, http.StatusOK, rec.Body.String())
		}
		row := loadTx(t, gdb, keepID)
		if row.AccountID == nil || *row.AccountID != keepAcct {
			t.Fatalf("survivor account_id = %v, want %s (keep account preserved when account_id absent)", row.AccountID, keepAcct)
		}
	})

	t.Run("account_id null clears survivor account", func(t *testing.T) {
		keepAcct := seedAccount(t, gdb, "merge-http-null-keep-acct")
		dropAcct := seedAccount(t, gdb, "merge-http-null-drop-acct")
		keepID := seedExpense(t, gdb, "merge-http-null-e1", &keepAcct)
		dropID := seedExpense(t, gdb, "merge-http-null-e2", &dropAcct)

		rec := postMerge(t, fmt.Sprintf(
			`{"mode":"duplicate","keepTransactionId":%q,"dropTransactionId":%q,"account_id":null}`,
			keepID, dropID))
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want %d; body=%s", rec.Code, http.StatusOK, rec.Body.String())
		}
		row := loadTx(t, gdb, keepID)
		if row.AccountID != nil {
			t.Fatalf("survivor account_id = %v, want nil (cleared by explicit null)", *row.AccountID)
		}
	})
}
