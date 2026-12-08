package domain

import (
	"encoding/json"
	"errors"
	"strings"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"portspendernote/internal/db"
)

type AssistantThreadView struct {
	ID        string                 `json:"id"`
	Title     string                 `json:"title"`
	CreatedAt string                 `json:"createdAt"`
	UpdatedAt string                 `json:"updatedAt"`
	Messages  []AssistantMessageView `json:"messages,omitempty"`
}

type AssistantMessageView struct {
	ID        string                  `json:"id"`
	ThreadID  string                  `json:"threadId"`
	Role      string                  `json:"role"`
	Content   string                  `json:"content"`
	Artifacts []AssistantToolArtifact `json:"artifacts"`
	CreatedAt string                  `json:"createdAt"`
}

func CreateAssistantThread(gdb *gorm.DB, title string) (*AssistantThreadView, error) {
	title = strings.TrimSpace(title)
	if title == "" {
		title = "New chat"
	}
	now := NowUtcIsoSeconds()
	thread := db.AssistantThread{
		ID:        uuid.NewString(),
		Title:     title,
		CreatedAt: now,
		UpdatedAt: now,
	}
	if err := gdb.Create(&thread).Error; err != nil {
		return nil, err
	}
	return assistantThreadView(thread, nil)
}

func ListAssistantThreads(gdb *gorm.DB) ([]AssistantThreadView, error) {
	var rows []db.AssistantThread
	if err := gdb.Order("updated_at DESC, rowid DESC").Find(&rows).Error; err != nil {
		return nil, err
	}
	threads := make([]AssistantThreadView, 0, len(rows))
	for _, row := range rows {
		thread, err := assistantThreadView(row, nil)
		if err != nil {
			return nil, err
		}
		threads = append(threads, *thread)
	}
	return threads, nil
}

func GetAssistantThread(gdb *gorm.DB, id string) (*AssistantThreadView, error) {
	var thread db.AssistantThread
	if err := gdb.Where("id = ?", id).First(&thread).Error; err != nil {
		if err == gorm.ErrRecordNotFound {
			return nil, &NotFoundError{Message: "Assistant thread not found."}
		}
		return nil, err
	}
	var messages []db.AssistantMessage
	if err := gdb.Where("thread_id = ?", id).Order("created_at ASC, rowid ASC").Find(&messages).Error; err != nil {
		return nil, err
	}
	return assistantThreadView(thread, messages)
}

func GetAssistantUserMessage(gdb *gorm.DB, threadID, messageID string) (*AssistantMessageView, error) {
	var message db.AssistantMessage
	if err := gdb.Where(
		"id = ? AND thread_id = ? AND role = ?",
		messageID, threadID, "user",
	).First(&message).Error; err != nil {
		if err == gorm.ErrRecordNotFound {
			return nil, &NotFoundError{Message: "User message not found in this Assistant thread."}
		}
		return nil, err
	}
	return assistantMessageView(message)
}

func AppendAssistantMessage(gdb *gorm.DB, threadID, role, content, artifactsJSON string) (*AssistantMessageView, error) {
	var thread db.AssistantThread
	if err := gdb.Where("id = ?", threadID).First(&thread).Error; err != nil {
		if err == gorm.ErrRecordNotFound {
			return nil, &NotFoundError{Message: "Assistant thread not found."}
		}
		return nil, err
	}
	if role != "user" && role != "assistant" {
		return nil, &ValidationError{Message: "Message role must be user or assistant."}
	}

	now := NowUtcIsoSeconds()
	message := db.AssistantMessage{
		ID:            uuid.NewString(),
		ThreadID:      threadID,
		Role:          role,
		Content:       content,
		ArtifactsJSON: artifactsJSON,
		CreatedAt:     now,
	}
	view, err := assistantMessageView(message)
	if err != nil {
		return nil, err
	}
	if err := gdb.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&message).Error; err != nil {
			return err
		}
		updates := map[string]any{"updated_at": now}
		if role == "user" && thread.Title == "New chat" {
			if derived := DeriveAssistantThreadTitle(content); derived != "" {
				updates["title"] = derived
			}
		}
		return tx.Model(&db.AssistantThread{}).Where("id = ?", threadID).Updates(updates).Error
	}); err != nil {
		return nil, err
	}
	return view, nil
}

func DeriveAssistantThreadTitle(prompt string) string {
	normalized := strings.Join(strings.Fields(prompt), " ")
	if normalized == "" {
		return "New chat"
	}
	runes := []rune(normalized)
	if len(runes) <= 60 {
		return normalized
	}
	truncated := string(runes[:60])
	if lastSpace := strings.LastIndex(truncated, " "); lastSpace > 0 {
		truncated = truncated[:lastSpace]
	}
	return strings.TrimSpace(truncated)
}

func DeleteAssistantThread(gdb *gorm.DB, id string) error {
	result := gdb.Delete(&db.AssistantThread{}, "id = ?", id)
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return &NotFoundError{Message: "Assistant thread not found."}
	}
	return nil
}

func assistantThreadView(thread db.AssistantThread, messages []db.AssistantMessage) (*AssistantThreadView, error) {
	view := &AssistantThreadView{
		ID:        thread.ID,
		Title:     thread.Title,
		CreatedAt: thread.CreatedAt,
		UpdatedAt: thread.UpdatedAt,
	}
	if messages == nil {
		view.Messages = nil
		return view, nil
	}
	view.Messages = make([]AssistantMessageView, 0, len(messages))
	for _, message := range messages {
		messageView, err := assistantMessageView(message)
		if err != nil {
			return nil, err
		}
		view.Messages = append(view.Messages, *messageView)
	}
	return view, nil
}

func assistantMessageView(message db.AssistantMessage) (*AssistantMessageView, error) {
	artifacts := []AssistantToolArtifact{}
	if raw := strings.TrimSpace(message.ArtifactsJSON); raw != "" {
		if strings.HasPrefix(raw, "[") {
			if err := json.Unmarshal([]byte(raw), &artifacts); err != nil {
				return nil, err
			}
		} else if !json.Valid([]byte(raw)) {
			return nil, errors.New("assistant message artifacts are not valid JSON")
		}
	}
	return &AssistantMessageView{
		ID:        message.ID,
		ThreadID:  message.ThreadID,
		Role:      message.Role,
		Content:   message.Content,
		Artifacts: artifacts,
		CreatedAt: message.CreatedAt,
	}, nil
}
