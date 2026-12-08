package route

import (
	"net/http"
	"strings"

	"portspendernote/internal/domain"
	"portspendernote/internal/httpx"
)

func GET(w http.ResponseWriter, r *http.Request) {
	gdb, ok := httpx.WithDB(w, r)
	if !ok {
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	thread, err := domain.GetAssistantThread(gdb, id)
	if err != nil {
		httpx.WriteDomainError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, thread)
}

func DELETE(w http.ResponseWriter, r *http.Request) {
	gdb, ok := httpx.WithDB(w, r)
	if !ok {
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	if err := domain.DeleteAssistantThread(gdb, id); err != nil {
		httpx.WriteDomainError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
