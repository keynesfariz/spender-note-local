package route

import (
	"net/http"

	"portspendernote/internal/domain"
	"portspendernote/internal/httpx"
	"portspendernote/internal/llm"
)

func POST(w http.ResponseWriter, r *http.Request) {
	gdb, ok := httpx.WithDB(w, r)
	if !ok {
		return
	}

	emailID := r.PathValue("emailId")
	res, err := domain.PromoteIgnoredEmail(gdb, r.Context(), emailID, nil)
	if err != nil {
		if llm.IsRuntimeError(err) || llm.IsExtractionError(err) {
			httpx.WriteError(w, http.StatusBadGateway, err.Error())
			return
		}
		httpx.WriteDomainError(w, err)
		return
	}

	httpx.WriteJSON(w, http.StatusOK, res)
}
