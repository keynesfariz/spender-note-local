package route

import (
	"encoding/json"
	"net/http"
	"strings"

	"portspendernote/internal/domain"
	"portspendernote/internal/httpx"
)

func POST(w http.ResponseWriter, r *http.Request) {
	gdb, ok := httpx.WithDB(w, r)
	if !ok {
		return
	}
	var body struct {
		Role      string                         `json:"role"`
		Content   string                         `json:"content"`
		Artifacts []domain.AssistantToolArtifact `json:"artifacts"`
	}
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	role := strings.TrimSpace(body.Role)
	content := strings.TrimSpace(body.Content)
	if content == "" {
		httpx.WriteError(w, http.StatusBadRequest, "Message content is required.")
		return
	}
	artifactsJSON := ""
	if len(body.Artifacts) > 0 {
		encoded, err := json.Marshal(body.Artifacts)
		if err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "Invalid artifacts payload.")
			return
		}
		artifactsJSON = string(encoded)
	}
	message, err := domain.AppendAssistantMessage(gdb, id, role, content, artifactsJSON)
	if err != nil {
		httpx.WriteDomainError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, message)
}
