package route

import (
	"net/http"
	"strconv"

	"portspendernote/internal/domain"
	"portspendernote/internal/httpx"
)

func GET(w http.ResponseWriter, r *http.Request) {
	gdb, ok := httpx.WithDB(w, r)
	if !ok {
		return
	}
	q := r.URL.Query()
	params := httpx.ParseListTransactionsParams(q)
	params.LedgerRange = q.Get("ledgerRange")
	params.Page, _ = strconv.Atoi(q.Get("page"))
	params.PageSize, _ = strconv.Atoi(q.Get("pageSize"))
	res, err := domain.ListTransactions(gdb, params)
	if err != nil {
		httpx.WriteDomainErrorWithFallback(w, err, http.StatusBadRequest)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, res)
}

func POST(w http.ResponseWriter, r *http.Request) {
	gdb, ok := httpx.WithDB(w, r)
	if !ok {
		return
	}
	var input domain.CreateManualTransactionInput
	if err := httpx.DecodeJSON(w, r, &input); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	if input.Kind != "" && !httpx.AllowLocalRequest(w, r, true) {
		return
	}
	tx, err := domain.CreateManualTransaction(gdb, input)
	if err != nil {
		httpx.WriteDomainErrorWithFallback(w, err, http.StatusBadRequest)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, tx)
}
