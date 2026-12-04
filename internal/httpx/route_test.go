package httpx

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"gorm.io/gorm"

	"portspendernote/internal/domain"
)

func TestWriteDomainError(t *testing.T) {
	cases := []struct {
		name       string
		err        error
		fallback   int
		wantStatus int
		wantMsg    string
	}{
		{"validation", &domain.ValidationError{Message: "bad input"}, 0, http.StatusBadRequest, "bad input"},
		{"wrapped validation", fmt.Errorf("outer: %w", &domain.ValidationError{Message: "bad input"}), http.StatusInternalServerError, http.StatusBadRequest, "bad input"},
		{"not found", &domain.NotFoundError{Message: "missing"}, 0, http.StatusNotFound, "missing"},
		{"wrapped not found overrides fallback", fmt.Errorf("outer: %w", &domain.NotFoundError{Message: "missing"}), http.StatusBadRequest, http.StatusNotFound, "missing"},
		{"gorm not found", gorm.ErrRecordNotFound, 0, http.StatusNotFound, "Record not found."},
		{"conflict", &domain.ConflictError{Message: "already done"}, 0, http.StatusConflict, "already done"},
		{"wrapped conflict overrides fallback", fmt.Errorf("outer: %w", &domain.ConflictError{Message: "already done"}), http.StatusBadRequest, http.StatusConflict, "already done"},
		{"unprocessable", &domain.UnprocessableError{Message: "no amount"}, 0, http.StatusUnprocessableEntity, "no amount"},
		{"untyped default 500", errors.New("boom"), 0, http.StatusInternalServerError, "boom"},
		{"untyped fallback 400", errors.New("bad"), http.StatusBadRequest, http.StatusBadRequest, "bad"},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rec := httptest.NewRecorder()
			if tc.fallback != 0 {
				WriteDomainErrorWithFallback(rec, tc.err, tc.fallback)
			} else {
				WriteDomainError(rec, tc.err)
			}
			if rec.Code != tc.wantStatus {
				t.Fatalf("status=%d, want %d", rec.Code, tc.wantStatus)
			}
			var body map[string]string
			if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
				t.Fatalf("unmarshal body: %v", err)
			}
			if body["error"] != tc.wantMsg {
				t.Fatalf("error=%q, want %q", body["error"], tc.wantMsg)
			}
		})
	}
}

func TestDecodeJSONWithKeys(t *testing.T) {
	type payload struct {
		Note *string `json:"note"`
		Name string  `json:"name"`
	}
	req := httptest.NewRequest(http.MethodPatch, "/test", strings.NewReader(`{"note":null,"name":"Coffee"}`))
	rec := httptest.NewRecorder()

	var dst payload
	keys, err := DecodeJSONWithKeys(rec, req, &dst)
	if err != nil {
		t.Fatalf("DecodeJSONWithKeys: %v", err)
	}
	if dst.Name != "Coffee" || dst.Note != nil {
		t.Fatalf("unexpected decoded payload: %+v", dst)
	}
	if _, ok := keys["note"]; !ok {
		t.Fatal("expected 'note' key to be present")
	}
	if _, ok := keys["missing"]; ok {
		t.Fatal("did not expect 'missing' key")
	}
}
