package llm

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestStreamChatCompletion_TextAndToolCalls(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = w.Write([]byte("data: {\"choices\":[{\"delta\":{\"content\":\"Hel\"}}]}\n\n"))
		_, _ = w.Write([]byte("data: {\"choices\":[{\"delta\":{\"content\":\"lo\"}}]}\n\n"))
		_, _ = w.Write([]byte("data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"id\":\"call-1\",\"type\":\"function\",\"function\":{\"name\":\"query_transactions\",\"arguments\":\"{\\\"unt\"}}]}}]}\n\n"))
		_, _ = w.Write([]byte("data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"function\":{\"arguments\":\"agged\\\":true}\"}}]}}]}\n\n"))
		_, _ = w.Write([]byte("data: [DONE]\n\n"))
	}))
	defer srv.Close()

	client, err := NewClient(srv.URL+"/v1", 5*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	var deltas []string
	result, err := client.StreamChatCompletion(context.Background(), StreamChatRequest{
		Model:    "tool-model",
		Messages: []ChatMessage{{Role: "user", Content: "Show untagged"}},
		Tools: []ToolDefinition{{Type: "function", Function: ToolFunction{
			Name: "query_transactions", Description: "Query transactions", Parameters: map[string]any{"type": "object"},
		}}},
	}, func(delta string) {
		deltas = append(deltas, delta)
	})
	if err != nil {
		t.Fatalf("stream: %v", err)
	}
	if result.Content != "Hello" || len(deltas) != 2 || deltas[0] != "Hel" || deltas[1] != "lo" {
		t.Fatalf("unexpected text stream: content=%q deltas=%v", result.Content, deltas)
	}
	if len(result.ToolCalls) != 1 || result.ToolCalls[0].Name != "query_transactions" || result.ToolCalls[0].Arguments != `{"untagged":true}` {
		t.Fatalf("unexpected tool calls: %+v", result.ToolCalls)
	}
}

func TestStreamChatCompletionOnlyClassifiesUnsupportedToolErrors(t *testing.T) {
	for _, tc := range []struct {
		name        string
		body        string
		wantSupport bool
	}{
		{"tools unsupported", `{"error":{"message":"tools unsupported"}}`, true},
		{"model does not support tools", `{"error":{"message":"This model does not support tools"}}`, true},
		{"function calling unavailable", `{"error":{"message":"function calling is not supported"}}`, true},
		{"unrelated bad request", `{"error":{"message":"Invalid max_tokens value"}}`, false},
		{"malformed tools value", `{"error":{"message":"Unrecognized value for tools"}}`, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(http.StatusBadRequest)
				_, _ = w.Write([]byte(tc.body))
			}))
			defer server.Close()

			client, err := NewClient(server.URL+"/v1", 5*time.Second)
			if err != nil {
				t.Fatal(err)
			}
			_, err = client.StreamChatCompletion(context.Background(), StreamChatRequest{
				Model: "tool-model",
				Tools: []ToolDefinition{{Type: "function", Function: ToolFunction{
					Name: "query_transactions", Parameters: map[string]any{"type": "object"},
				}}},
			}, nil)
			gotSupport := errors.Is(err, ErrToolsUnsupported)
			if gotSupport != tc.wantSupport {
				t.Fatalf("ErrToolsUnsupported=%t, want %t; error=%v", gotSupport, tc.wantSupport, err)
			}
		})
	}
}
