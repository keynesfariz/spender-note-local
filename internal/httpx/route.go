package httpx

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"gorm.io/gorm"

	"cashnote/internal/db"
	"cashnote/internal/domain"
)

// WithDB acquires the SQLite handle bound to the request context, writing a
// 500 JSON error and returning false if the database cannot be opened.
func WithDB(w http.ResponseWriter, r *http.Request) (*gorm.DB, bool) {
	gdb, err := db.GetDB()
	if err != nil {
		WriteError(w, http.StatusInternalServerError, err.Error())
		return nil, false
	}
	return gdb.WithContext(r.Context()), true
}

// WriteDomainError maps typed domain errors and gorm.ErrRecordNotFound to
// their canonical HTTP status codes, defaulting untyped errors to 500.
func WriteDomainError(w http.ResponseWriter, err error) {
	WriteDomainErrorWithFallback(w, err, http.StatusInternalServerError)
}

// WriteDomainErrorWithFallback maps typed domain errors and
// gorm.ErrRecordNotFound to their canonical HTTP status codes, using
// fallbackStatus for untyped errors.
func WriteDomainErrorWithFallback(w http.ResponseWriter, err error, fallbackStatus int) {
	if err == nil {
		return
	}
	var ve *domain.ValidationError
	var nfe *domain.NotFoundError
	var ce *domain.ConflictError
	var ue *domain.UnprocessableError
	switch {
	case errors.As(err, &ve):
		WriteError(w, http.StatusBadRequest, ve.Error())
	case errors.As(err, &nfe):
		WriteError(w, http.StatusNotFound, nfe.Error())
	case errors.Is(err, gorm.ErrRecordNotFound):
		WriteError(w, http.StatusNotFound, "Record not found.")
	case errors.As(err, &ce):
		WriteError(w, http.StatusConflict, ce.Error())
	case errors.As(err, &ue):
		WriteError(w, http.StatusUnprocessableEntity, ue.Error())
	default:
		WriteError(w, fallbackStatus, err.Error())
	}
}

// DecodeJSONWithKeys reads the request body once (up to 2 MiB), unmarshals it
// into dst, and returns the set of top-level JSON keys present in the payload.
func DecodeJSONWithKeys(w http.ResponseWriter, r *http.Request, dst any) (map[string]struct{}, error) {
	r.Body = http.MaxBytesReader(w, r.Body, 2<<20)
	body, err := io.ReadAll(r.Body)
	if err != nil {
		return nil, errors.New("Invalid JSON request body.")
	}
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(body, &raw); err != nil {
		return nil, errors.New("Invalid JSON request body.")
	}
	if err := json.Unmarshal(body, dst); err != nil {
		return nil, errors.New("Invalid JSON request body.")
	}
	keys := make(map[string]struct{}, len(raw))
	for k := range raw {
		keys[k] = struct{}{}
	}
	return keys, nil
}

// ParseListTransactionsParams parses shared transaction filter query parameters.
func ParseListTransactionsParams(q url.Values) domain.ListTransactionsParams {
	var minAmountMinor, maxAmountMinor *int64
	if raw := q.Get("minAmount"); raw != "" {
		if value, err := strconv.ParseInt(raw, 10, 64); err == nil {
			minAmountMinor = &value
		}
	}
	if raw := q.Get("maxAmount"); raw != "" {
		if value, err := strconv.ParseInt(raw, 10, 64); err == nil {
			maxAmountMinor = &value
		}
	}
	kind := q.Get("kind")
	if kind == "" {
		kind = q.Get("type")
	}
	return domain.ListTransactionsParams{
		Month:                  q.Get("month"),
		StartDate:              q.Get("startDate"),
		EndDate:                q.Get("endDate"),
		Category:               q.Get("category"),
		Tag:                    q.Get("tag"),
		AccountID:              q.Get("accountId"),
		Kind:                   kind,
		SourceType:             q.Get("sourceType"),
		DestinationAccountType: q.Get("destination_account_type"),
		Search:                 q.Get("search"),
		Sort:                   strings.TrimSpace(q.Get("sort")),
		UnreviewedOnly:         q.Get("unreviewedOnly") == "true" || q.Get("unreviewedOnly") == "1",
		UntaggedOnly:           q.Get("untagged") == "true" || q.Get("untagged") == "1",
		UncategorizedOnly:      q.Get("uncategorized") == "true" || q.Get("uncategorized") == "1",
		MinAmountMinor:         minAmountMinor,
		MaxAmountMinor:         maxAmountMinor,
	}
}
