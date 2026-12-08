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
		Name string          `json:"name"`
		Args json.RawMessage `json:"args"`
	}
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	name := strings.TrimSpace(body.Name)
	if name == "" {
		httpx.WriteError(w, http.StatusBadRequest, "Tool name is required.")
		return
	}
	rawArgs := strings.TrimSpace(string(body.Args))
	if rawArgs == "null" {
		rawArgs = ""
	}
	data, artifact, err := domain.ExecuteAssistantTool(gdb, name, rawArgs)
	if err != nil {
		httpx.WriteDomainError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"data":     data,
		"artifact": artifact,
	})
}
