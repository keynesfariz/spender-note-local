package route

import (
	"encoding/json"
	"net/http"
	"strings"

	"portspendernote/internal/domain"
	"portspendernote/internal/httpx"
)

func writeSSE(w http.ResponseWriter, eventType string, data any) {
	payload, _ := json.Marshal(map[string]any{"type": eventType, "data": data})
	_, _ = w.Write([]byte("data: " + string(payload) + "\n\n"))
	if flusher, ok := w.(interface{ Flush() }); ok {
		flusher.Flush()
	} else {
		_ = http.NewResponseController(w).Flush()
	}
}

func POST(w http.ResponseWriter, r *http.Request) {
	gdb, ok := httpx.WithDB(w, r)
	if !ok {
		return
	}
	var body struct {
		Prompt         string `json:"prompt"`
		RerunMessageID string `json:"rerunMessageId"`
	}
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	prompt := strings.TrimSpace(body.Prompt)
	if rerunMessageID := strings.TrimSpace(body.RerunMessageID); rerunMessageID != "" {
		message, err := domain.GetAssistantUserMessage(gdb, id, rerunMessageID)
		if err != nil {
			httpx.WriteDomainError(w, err)
			return
		}
		prompt = strings.TrimSpace(message.Content)
	}
	if prompt == "" {
		httpx.WriteError(w, http.StatusBadRequest, "Prompt is required.")
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache, no-transform")
	w.Header().Set("X-Accel-Buffering", "no")
	w.WriteHeader(http.StatusOK)

	_, err := domain.RunAssistantTurn(gdb, id, prompt, func(eventType string, data any) {
		writeSSE(w, eventType, data)
	})
	if err != nil {
		return
	}
}
