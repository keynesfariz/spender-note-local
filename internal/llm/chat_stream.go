package llm

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"sort"
	"strings"
)

var ErrToolsUnsupported = errors.New("local LLM server does not support tools")

type ChatMessage struct {
	Role       string     `json:"role"`
	Content    string     `json:"content,omitempty"`
	ToolCalls  []ToolCall `json:"tool_calls,omitempty"`
	ToolCallID string     `json:"tool_call_id,omitempty"`
}

type ToolFunction struct {
	Name        string         `json:"name"`
	Description string         `json:"description,omitempty"`
	Parameters  map[string]any `json:"parameters"`
}

type ToolDefinition struct {
	Type     string       `json:"type"`
	Function ToolFunction `json:"function"`
}

type ToolCall struct {
	ID        string `json:"id"`
	Type      string `json:"type,omitempty"`
	Name      string `json:"name,omitempty"`
	Arguments string `json:"arguments"`
}

func (c ToolCall) MarshalJSON() ([]byte, error) {
	return json.Marshal(map[string]any{
		"id":   c.ID,
		"type": "function",
		"function": map[string]string{
			"name":      c.Name,
			"arguments": c.Arguments,
		},
	})
}

type StreamChatRequest struct {
	Model       string           `json:"model"`
	Messages    []ChatMessage    `json:"messages"`
	Tools       []ToolDefinition `json:"tools,omitempty"`
	Temperature float64          `json:"temperature,omitempty"`
	MaxTokens   int              `json:"max_tokens,omitempty"`
	Stream      bool             `json:"stream"`
}

type StreamChatResult struct {
	Content   string
	ToolCalls []ToolCall
}

type streamedToolCall struct {
	ID        string
	Type      string
	Name      string
	Arguments strings.Builder
}

func (c *Client) StreamChatCompletion(ctx context.Context, req StreamChatRequest, onDelta func(string)) (*StreamChatResult, error) {
	req.Stream = true
	body, err := json.Marshal(req)
	if err != nil {
		return nil, &RuntimeError{Message: "Failed to encode streamed LLM request", Cause: err}
	}
	requestCtx, cancel := context.WithTimeout(ctx, c.Timeout)
	defer cancel()
	httpReq, err := http.NewRequestWithContext(requestCtx, http.MethodPost, c.BaseURL+"/chat/completions", bytes.NewReader(body))
	if err != nil {
		return nil, &RuntimeError{Message: "Failed to build streamed LLM request", Cause: err}
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Accept", "text/event-stream")

	res, err := c.httpClient().Do(httpReq)
	if err != nil {
		if ctx.Err() != nil {
			return nil, &RuntimeError{Message: "LLM assistant cancelled", Cause: ctx.Err()}
		}
		if requestCtx.Err() != nil {
			return nil, &RuntimeError{Message: fmt.Sprintf("LLM assistant timed out after %dms", c.Timeout.Milliseconds()), Cause: requestCtx.Err()}
		}
		return nil, &RuntimeError{Message: "Cannot reach the local LLM server", Cause: err}
	}
	defer res.Body.Close()

	if res.StatusCode < 200 || res.StatusCode >= 300 {
		raw, _ := io.ReadAll(io.LimitReader(res.Body, 1<<20))
		message := strings.TrimSpace(string(raw))
		if res.StatusCode == http.StatusBadRequest && len(req.Tools) > 0 && isToolsUnsupportedMessage(message) {
			return nil, fmt.Errorf("%w: HTTP 400: %s", ErrToolsUnsupported, message)
		}
		return nil, &RuntimeError{Message: fmt.Sprintf("Local LLM server returned HTTP %d: %s", res.StatusCode, message)}
	}

	scanner := bufio.NewScanner(res.Body)
	scanner.Buffer(make([]byte, 64*1024), 2*1024*1024)
	var content strings.Builder
	toolCalls := map[int]*streamedToolCall{}

	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || !strings.HasPrefix(line, "data:") {
			continue
		}
		payload := strings.TrimSpace(strings.TrimPrefix(line, "data:"))
		if payload == "[DONE]" {
			break
		}
		var chunk struct {
			Choices []struct {
				Delta struct {
					Content   string `json:"content"`
					ToolCalls []struct {
						Index    int    `json:"index"`
						ID       string `json:"id"`
						Type     string `json:"type"`
						Function struct {
							Name      string `json:"name"`
							Arguments string `json:"arguments"`
						} `json:"function"`
					} `json:"tool_calls"`
				} `json:"delta"`
			} `json:"choices"`
			Error *struct {
				Message string `json:"message"`
			} `json:"error"`
		}
		if err := json.Unmarshal([]byte(payload), &chunk); err != nil {
			return nil, &RuntimeError{Message: "Invalid SSE JSON from local LLM server", Cause: err}
		}
		if chunk.Error != nil {
			return nil, &RuntimeError{Message: chunk.Error.Message}
		}
		for _, choice := range chunk.Choices {
			if choice.Delta.Content != "" {
				content.WriteString(choice.Delta.Content)
				if onDelta != nil {
					onDelta(choice.Delta.Content)
				}
			}
			for _, deltaCall := range choice.Delta.ToolCalls {
				call := toolCalls[deltaCall.Index]
				if call == nil {
					call = &streamedToolCall{}
					toolCalls[deltaCall.Index] = call
				}
				if deltaCall.ID != "" {
					call.ID = deltaCall.ID
				}
				if deltaCall.Type != "" {
					call.Type = deltaCall.Type
				}
				if deltaCall.Function.Name != "" {
					call.Name = deltaCall.Function.Name
				}
				call.Arguments.WriteString(deltaCall.Function.Arguments)
			}
		}
	}
	if err := scanner.Err(); err != nil {
		if ctx.Err() != nil {
			return nil, &RuntimeError{Message: "LLM assistant cancelled", Cause: ctx.Err()}
		}
		return nil, &RuntimeError{Message: "Failed reading streamed LLM response", Cause: err}
	}

	indexes := make([]int, 0, len(toolCalls))
	for index := range toolCalls {
		indexes = append(indexes, index)
	}
	sort.Ints(indexes)
	calls := make([]ToolCall, 0, len(indexes))
	for _, index := range indexes {
		call := toolCalls[index]
		calls = append(calls, ToolCall{
			ID: call.ID, Type: call.Type, Name: call.Name, Arguments: call.Arguments.String(),
		})
	}
	return &StreamChatResult{Content: content.String(), ToolCalls: calls}, nil
}

func isToolsUnsupportedMessage(message string) bool {
	message = strings.ToLower(message)
	mentionsToolCalling := strings.Contains(message, "tool") ||
		strings.Contains(message, "function call") ||
		strings.Contains(message, "function_call")
	if !mentionsToolCalling {
		return false
	}
	for _, unsupported := range []string{
		"unsupported", "not supported", "does not support", "doesn't support",
		"not available", "unavailable", "not implemented", "disabled",
		"unknown parameter", "unknown field", "unexpected field",
		"unrecognized field", "unrecognized request argument",
		"not allowed", "not permitted",
	} {
		if strings.Contains(message, unsupported) {
			return true
		}
	}
	return false
}
