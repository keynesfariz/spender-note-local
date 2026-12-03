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

	var input domain.EnrichTransactionsInput
	if err := httpx.DecodeJSON(w, r, &input); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}

	preview, err := domain.EnrichTransactionsFromSources(gdb, r.Context(), input.TransactionIDs)
	if err != nil {
		if llm.IsRuntimeError(err) || llm.IsExtractionError(err) {
			httpx.WriteError(w, http.StatusBadGateway, err.Error())
			return
		}
		httpx.WriteDomainError(w, err)
		return
	}

	httpx.WriteJSON(w, http.StatusOK, preview)
}
