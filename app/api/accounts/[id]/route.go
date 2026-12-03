package route

import (
	"net/http"

	"portspendernote/internal/domain"
	"portspendernote/internal/httpx"
)

func PATCH(w http.ResponseWriter, r *http.Request) {
	gdb, ok := httpx.WithDB(w, r)
	if !ok {
		return
	}
	id := r.PathValue("id")
	var patch domain.UpdateAccountInput
	keys, err := httpx.DecodeJSONWithKeys(w, r, &patch)
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	if _, ok := keys["initial_balance_minor"]; ok {
		patch.HasInitialBalance = true
	}
	if _, ok := keys["statement_day"]; ok {
		patch.HasStatementDay = true
	}
	if _, ok := keys["identifiers"]; ok {
		patch.HasIdentifiers = true
	}

	acct, err := domain.UpdateAccount(gdb, id, patch)
	if err != nil {
		httpx.WriteDomainErrorWithFallback(w, err, http.StatusBadRequest)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, acct)
}

func DELETE(w http.ResponseWriter, r *http.Request) {
	gdb, ok := httpx.WithDB(w, r)
	if !ok {
		return
	}
	id := r.PathValue("id")
	if err := domain.DeleteAccount(gdb, id); err != nil {
		httpx.WriteDomainErrorWithFallback(w, err, http.StatusBadRequest)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
}
