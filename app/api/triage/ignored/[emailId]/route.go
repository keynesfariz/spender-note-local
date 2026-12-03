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

	body, err := domain.GetIgnoredEmailBody(gdb, r.PathValue("emailId"))
	if err != nil {
		httpx.WriteDomainError(w, err)
		return
	}

	httpx.WriteJSON(w, http.StatusOK, map[string]string{"cleaned_text": body})
}
