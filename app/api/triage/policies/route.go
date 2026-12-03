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

	q := r.URL.Query()
	policies, err := domain.ListTriagePolicies(gdb, domain.ListTriagePoliciesParams{
		SenderEmail: q.Get("senderEmail"),
		Search:      q.Get("search"),
	})
	if err != nil {
		httpx.WriteDomainError(w, err)
		return
	}

	httpx.WriteJSON(w, http.StatusOK, policies)
}
