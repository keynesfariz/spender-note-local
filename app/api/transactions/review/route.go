package route

import (
	"net/http"

	"portspendernote/internal/domain"
	"portspendernote/internal/httpx"
)

func POST(w http.ResponseWriter, r *http.Request) {
	gdb, ok := httpx.WithDB(w, r)
	if !ok {
		return
	}

	var body struct {
		TransactionIDs []string `json:"transactionIds"`
	}
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}

	updated, err := domain.MarkTransactionsReviewed(gdb, body.TransactionIDs)
	if err != nil {
		httpx.WriteDomainErrorWithFallback(w, err, http.StatusBadRequest)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]int64{"updatedCount": updated})
}
