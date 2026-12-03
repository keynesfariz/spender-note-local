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
	acct, err := domain.ConfirmAccount(gdb, r.PathValue("id"))
	if err != nil {
		httpx.WriteDomainErrorWithFallback(w, err, http.StatusBadRequest)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, acct)
}
