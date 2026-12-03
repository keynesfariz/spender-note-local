package route

import (
	"net/http"
	"strconv"

	"portspendernote/internal/domain"
	"portspendernote/internal/httpx"
)

func GET(w http.ResponseWriter, r *http.Request) {
	if !httpx.AllowLocalRequest(w, r, false) {
		return
	}
	gdb, ok := httpx.WithDB(w, r)
	if !ok {
		return
	}

	q := r.URL.Query()
	page, _ := strconv.Atoi(q.Get("page"))
	pageSize, _ := strconv.Atoi(q.Get("pageSize"))
	list := domain.ListSkippedTransactions
	if q.Get("withoutDraft") == "true" {
		list = domain.ListSkippedPaymentEmails
	}
	res, err := list(gdb, page, pageSize)
	if err != nil {
		httpx.WriteDomainError(w, err)
		return
	}

	httpx.WriteJSON(w, http.StatusOK, res)
}
