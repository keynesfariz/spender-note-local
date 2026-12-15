package route

import (
	"encoding/json"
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

func TestMain(m *testing.M) {
	dir, err := os.MkdirTemp("", "tags-delete-route-test-")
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

func seedTag(t *testing.T, gdb *gorm.DB, prefix string) *domain.TagSummary {
	t.Helper()
	name := fmt.Sprintf("%s-%d", prefix, seedSeq.Add(1))
	tag, err := domain.CreateTag(gdb, domain.CreateTagInput{Name: name})
	if err != nil {
		t.Fatalf("CreateTag %s: %v", name, err)
	}
	return tag
}

func postDelete(t *testing.T, body string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/api/tags/delete", strings.NewReader(body))
	rec := httptest.NewRecorder()
	POST(rec, req)
	return rec
}

func requireStatus(t *testing.T, rec *httptest.ResponseRecorder, want int) {
	t.Helper()
	if rec.Code != want {
		t.Fatalf("status = %d, want %d; body=%s", rec.Code, want, rec.Body.String())
	}
}

func tagCount(t *testing.T, gdb *gorm.DB, id string) int64 {
	t.Helper()
	var count int64
	gdb.Model(&db.Tag{}).Where("id = ?", id).Count(&count)
	return count
}

func TestPOSTTagsDelete(t *testing.T) {
	gdb := testDB(t)

	t.Run("deletes batch and returns deletedCount", func(t *testing.T) {
		a := seedTag(t, gdb, "BulkWork")
		b := seedTag(t, gdb, "BulkTrip")
		rec := postDelete(t, fmt.Sprintf(`{"tagIds":[%q,%q]}`, a.ID, b.ID))
		requireStatus(t, rec, http.StatusOK)
		var body map[string]int64
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatalf("decode body: %v (%s)", err, rec.Body.String())
		}
		if body["deletedCount"] != 2 {
			t.Fatalf("deletedCount = %d, want 2; body=%s", body["deletedCount"], rec.Body.String())
		}
		if tagCount(t, gdb, a.ID) != 0 || tagCount(t, gdb, b.ID) != 0 {
			t.Fatalf("expected both tags deleted")
		}
	})

	t.Run("invalid JSON is 400", func(t *testing.T) {
		rec := postDelete(t, `{"tagIds":`)
		requireStatus(t, rec, http.StatusBadRequest)
		var body map[string]string
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatalf("decode body: %v (%s)", err, rec.Body.String())
		}
		if body["error"] != "Invalid JSON request body." {
			t.Fatalf("error = %q, want decode error; body=%s", body["error"], rec.Body.String())
		}
	})

	t.Run("empty ids is 400", func(t *testing.T) {
		rec := postDelete(t, `{"tagIds":[]}`)
		requireStatus(t, rec, http.StatusBadRequest)
	})

	t.Run("missing id is 404 and rolls back batch", func(t *testing.T) {
		a := seedTag(t, gdb, "BulkStay")
		rec := postDelete(t, fmt.Sprintf(`{"tagIds":[%q,"tag-missing"]}`, a.ID))
		requireStatus(t, rec, http.StatusNotFound)
		if tagCount(t, gdb, a.ID) != 1 {
			t.Fatalf("expected tag to survive 404 rollback")
		}
	})
}
