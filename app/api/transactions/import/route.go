package route

import (
	"net/http"

	"portspendernote/internal/domain"
	"portspendernote/internal/httpx"
)

func POST(w http.ResponseWriter, r *http.Request) {
	if !httpx.AllowLocalRequest(w, r, true) {
		return
	}
	gdb, ok := httpx.WithDB(w, r)
	if !ok {
		return
	}
	var input domain.ImportManualTransactionsInput
	if err := httpx.DecodeJSON(w, r, &input); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	res, err := domain.ImportManualTransactions(gdb, input)
	if err != nil {
		httpx.WriteDomainErrorWithFallback(w, err, http.StatusBadRequest)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, res)
}
