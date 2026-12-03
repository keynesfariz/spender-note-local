package route

import (
	"net/http"

	"portspendernote/internal/domain"
	"portspendernote/internal/httpx"
)

func GET(w http.ResponseWriter, r *http.Request) {
	gdb, ok := httpx.WithDB(w, r)
	if !ok {
		return
	}
	id := r.PathValue("id")
	query := r.URL.Query()
	if query.Has("sourceEmailId") {
		body, err := domain.GetTransactionSourceBody(gdb, id, query.Get("sourceEmailId"))
		if err != nil {
			httpx.WriteDomainError(w, err)
			return
		}
		httpx.WriteJSON(w, http.StatusOK, body)
		return
	}
	var scope *domain.ListTransactionsParams
	if query.Get("includeNeighbors") == "1" || query.Get("includeNeighbors") == "true" {
		parsed := httpx.ParseListTransactionsParams(query)
		scope = &parsed
	}
	detail, err := domain.GetTransactionInspector(gdb, id, scope)
	if err != nil {
		httpx.WriteDomainError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, detail)
}

func PATCH(w http.ResponseWriter, r *http.Request) {
	gdb, ok := httpx.WithDB(w, r)
	if !ok {
		return
	}
	var patch domain.UpdateTransactionInput
	keys, err := httpx.DecodeJSONWithKeys(w, r, &patch)
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	if _, ok := keys["account_id"]; ok {
		patch.HasAccountID = true
	}
	if _, ok := keys["note"]; ok {
		patch.HasNote = true
	}
	if _, ok := keys["tag_ids"]; ok {
		patch.HasTagIDs = true
	}

	tx, err := domain.UpdateTransaction(gdb, r.PathValue("id"), patch)
	if err != nil {
		httpx.WriteDomainErrorWithFallback(w, err, http.StatusBadRequest)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, tx)
}

func DELETE(w http.ResponseWriter, r *http.Request) {
	gdb, ok := httpx.WithDB(w, r)
	if !ok {
		return
	}
	if err := domain.DeleteTransaction(gdb, r.PathValue("id")); err != nil {
		httpx.WriteDomainErrorWithFallback(w, err, http.StatusBadRequest)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
}
