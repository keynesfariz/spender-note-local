package route

import (
	"net/http"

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
	body, err := domain.GetSkippedPaymentEmailBody(gdb, r.PathValue("emailId"))
	if err != nil {
		httpx.WriteDomainError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.WriteJSON(w, http.StatusOK, map[string]string{"cleanedText": body})
}
