package route

import (
	"net/http"

	"cashnote/internal/domain"
	"cashnote/internal/httpx"
)

func POST(w http.ResponseWriter, r *http.Request) {
	gdb, ok := httpx.WithDB(w, r)
	if !ok {
		return
	}

	var body domain.BulkUpdateTransactionsInput
	keys, err := httpx.DecodeJSONWithKeys(w, r, &body)
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	if _, ok := keys["account_id"]; ok {
		body.HasAccountID = true
	}
	if _, ok := keys["category"]; ok {
		body.HasCategory = true
	}
	if _, ok := keys["tag_ids"]; ok {
		if body.TagIDs == nil {
			httpx.WriteError(w, http.StatusBadRequest, "tag_ids must be an array when present.")
			return
		}
		body.HasTagIDs = true
	}

	result, err := domain.BulkUpdateTransactions(gdb, body)
	if err != nil {
		httpx.WriteDomainErrorWithFallback(w, err, http.StatusBadRequest)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, result)
}
