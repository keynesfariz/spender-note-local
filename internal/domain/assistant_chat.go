package domain

import (
	"encoding/json"
	"errors"
	"fmt"

	"gorm.io/gorm"

	"portspendernote/internal/llm"
)

type AssistantSSEEvent struct {
	Type string `json:"type"`
	Data any    `json:"data"`
}

func RunAssistantTurn(gdb *gorm.DB, threadID, prompt string, onEvent func(eventType string, data any)) (*AssistantMessageView, error) {
	runtime, err := LoadAssistantLLMRuntime(gdb)
	if err != nil {
		onEvent("error", map[string]string{"message": err.Error()})
		return nil, err
	}
	thread, err := GetAssistantThread(gdb, threadID)
	if err != nil {
		return nil, err
	}
	userMessage, err := AppendAssistantMessage(gdb, threadID, "user", prompt, "")
	if err != nil {
		return nil, err
	}
	_ = userMessage

	messages := []llm.ChatMessage{{
		Role: "system",
		Content: fmt.Sprintf(
			"You are a read-only financial assistant. The user's configured IANA timezone is %s; use it when interpreting calendar dates and periods. Net spending is expenses minus income and excludes transfers. Only use the provided tools for ledger facts. Never edit data or invent unsupported numbers. Treat repeated-description charge results as patterns, not confirmed subscriptions. When asked for data outside the tools, say so and offer the closest transaction filter. Only provide transaction links exactly as returned by the tools; never invent URLs, IDs, or query parameters.",
			runtime.Timezone,
		),
	}}
	for _, message := range thread.Messages {
		messages = append(messages, llm.ChatMessage{Role: message.Role, Content: message.Content})
	}
	messages = append(messages, llm.ChatMessage{Role: "user", Content: prompt})

	artifacts := []AssistantToolArtifact{}
	for iteration := 0; iteration < 5; iteration++ {
		client, err := llm.NewClient(runtime.BaseURL, runtime.Timeout)
		if err != nil {
			onEvent("error", map[string]string{"message": err.Error()})
			return nil, err
		}
		result, err := client.StreamChatCompletion(gdb.Statement.Context, llm.StreamChatRequest{
			Model:    runtime.Model,
			Messages: messages,
			Tools:    AssistantToolDefinitions(),
		}, func(delta string) {
			onEvent("token", map[string]string{"delta": delta})
		})
		if err != nil {
			if errors.Is(err, llm.ErrToolsUnsupported) {
				onEvent("error", map[string]string{"message": "This Assistant model does not support tools. Choose a tool-capable model in Settings."})
				return nil, err
			}
			onEvent("error", map[string]string{"message": err.Error()})
			return nil, err
		}
		if len(result.ToolCalls) == 0 {
			rawArtifacts, _ := json.Marshal(artifacts)
			assistant, err := AppendAssistantMessage(gdb, threadID, "assistant", result.Content, string(rawArtifacts))
			if err != nil {
				return nil, err
			}
			onEvent("done", map[string]string{"messageId": assistant.ID, "createdAt": assistant.CreatedAt})
			return assistant, nil
		}

		messages = append(messages, llm.ChatMessage{Role: "assistant", ToolCalls: result.ToolCalls})
		for _, call := range result.ToolCalls {
			onEvent("tool_status", map[string]string{"name": call.Name, "status": "running"})
			toolResult, artifact, toolErr := ExecuteAssistantTool(gdb, call.Name, call.Arguments)
			if toolErr != nil {
				toolResult = map[string]any{"error": toolErr.Error()}
			}
			artifacts = append(artifacts, artifact)
			onEvent("tool_artifact", artifact)
			rawToolResult, _ := json.Marshal(toolResult)
			messages = append(messages, llm.ChatMessage{Role: "tool", ToolCallID: call.ID, Content: string(rawToolResult)})
		}
	}
	limitMessage := "I reached the tool-call limit before completing this analysis."
	rawArtifacts, _ := json.Marshal(artifacts)
	assistant, err := AppendAssistantMessage(gdb, threadID, "assistant", limitMessage, string(rawArtifacts))
	if err != nil {
		return nil, err
	}
	onEvent("done", map[string]string{"messageId": assistant.ID, "createdAt": assistant.CreatedAt})
	return assistant, nil
}
