package domain

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"gorm.io/gorm"

	"portspendernote/internal/db"
	"portspendernote/internal/llm"
)

func TestRunAssistantTurnPersistsToolRoundTripAndEvents(t *testing.T) {
	gdb := openDomainTestDB(t)
	thread, err := CreateAssistantThread(gdb, "Analysis")
	if err != nil {
		t.Fatal(err)
	}

	var requests []struct {
		Messages []llm.ChatMessage `json:"messages"`
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var request struct {
			Messages []llm.ChatMessage `json:"messages"`
		}
		if err := json.NewDecoder(r.Body).Decode(&request); err != nil {
			t.Errorf("decode LLM request: %v", err)
			return
		}
		requests = append(requests, request)
		w.Header().Set("Content-Type", "text/event-stream")
		if len(requests) == 1 {
			_, _ = fmt.Fprint(w, `data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call-1","type":"function","function":{"name":"query_transactions","arguments":"{}"}}]}}]}`+"\n\n")
		} else {
			_, _ = fmt.Fprint(w, `data: {"choices":[{"delta":{"content":"Grounded answer"}}]}`+"\n\n")
		}
		_, _ = fmt.Fprint(w, "data: [DONE]\n\n")
	}))
	defer server.Close()
	configureAssistantTestLLM(t, gdb, server.URL)

	var events []string
	message, err := RunAssistantTurn(gdb, thread.ID, "Summarize my spending", func(eventType string, _ any) {
		events = append(events, eventType)
	})
	if err != nil {
		t.Fatal(err)
	}
	if message.Content != "Grounded answer" {
		t.Fatalf("unexpected assistant response: %+v", message)
	}
	wantEvents := []string{"tool_status", "tool_artifact", "token", "done"}
	if fmt.Sprint(events) != fmt.Sprint(wantEvents) {
		t.Fatalf("unexpected SSE event order: got %v want %v", events, wantEvents)
	}
	if len(requests) != 2 || !strings.Contains(requests[0].Messages[0].Content, "Asia/Jakarta") {
		t.Fatalf("configured timezone missing from system prompt or tool round trip: %+v", requests)
	}
	saved, err := GetAssistantThread(gdb, thread.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(saved.Messages) != 2 || saved.Messages[0].Role != "user" ||
		saved.Messages[0].Content != "Summarize my spending" ||
		saved.Messages[1].Role != "assistant" || saved.Messages[1].Content != "Grounded answer" {
		t.Fatalf("messages were not persisted in turn order: %+v", saved.Messages)
	}
	artifacts := saved.Messages[1].Artifacts
	if len(artifacts) != 1 || artifacts[0].ToolSummary != "Checked matching transactions" {
		t.Fatalf("tool artifact was not persisted: %+v", artifacts)
	}
}

func TestRunAssistantTurnStopsAfterFiveToolIterations(t *testing.T) {
	gdb := openDomainTestDB(t)
	thread, err := CreateAssistantThread(gdb, "Loop")
	if err != nil {
		t.Fatal(err)
	}
	requestCount := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		requestCount++
		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = fmt.Fprint(w, `data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call-loop","type":"function","function":{"name":"query_transactions","arguments":"{}"}}]}}]}`+"\n\n")
		_, _ = fmt.Fprint(w, "data: [DONE]\n\n")
	}))
	defer server.Close()
	configureAssistantTestLLM(t, gdb, server.URL)

	var events []string
	message, err := RunAssistantTurn(gdb, thread.ID, "Keep looping", func(eventType string, _ any) {
		events = append(events, eventType)
	})
	if err != nil {
		t.Fatal(err)
	}
	if requestCount != 5 || message.Content != "I reached the tool-call limit before completing this analysis." {
		t.Fatalf("tool loop did not stop at five iterations: requests=%d message=%q", requestCount, message.Content)
	}
	if len(events) != 11 || events[len(events)-1] != "done" {
		t.Fatalf("unexpected events at loop limit: %v", events)
	}
}

func configureAssistantTestLLM(t *testing.T, gdb *gorm.DB, serverURL string) {
	t.Helper()
	if err := gdb.Model(&db.AppSetting{}).Where("id = 1").Updates(map[string]any{
		"llm_base_url":   serverURL + "/v1",
		"llm_model":      "assistant-test-model",
		"llm_timeout_ms": int((5 * time.Second).Milliseconds()),
	}).Error; err != nil {
		t.Fatal(err)
	}
}
