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
	if r.URL.Query().Get("view") == "options" {
		options, err := domain.ListAccountOptions(gdb)
		if err != nil {
			httpx.WriteDomainError(w, err)
			return
		}
		httpx.WriteJSON(w, http.StatusOK, options)
		return
	}
	accounts, err := domain.ListAccounts(gdb)
	if err != nil {
		httpx.WriteDomainError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, accounts)
}

func POST(w http.ResponseWriter, r *http.Request) {
	gdb, ok := httpx.WithDB(w, r)
	if !ok {
		return
	}
	var input domain.CreateAccountInput
	keys, err := httpx.DecodeJSONWithKeys(w, r, &input)
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	if _, ok := keys["identifiers"]; ok {
		input.HasIdentifiers = true
	}
	acct, err := domain.CreateAccount(gdb, input)
	if err != nil {
		httpx.WriteDomainErrorWithFallback(w, err, http.StatusBadRequest)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, acct)
}
