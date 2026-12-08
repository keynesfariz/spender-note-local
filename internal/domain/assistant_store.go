package domain

import (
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
	ID            string `json:"id"`
	ThreadID      string `json:"threadId"`
	Role          string `json:"role"`
	Content       string `json:"content"`
	ArtifactsJSON string `json:"artifactsJson"`
	CreatedAt     string `json:"createdAt"`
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
	return assistantThreadView(thread, nil), nil
}

func ListAssistantThreads(gdb *gorm.DB) ([]AssistantThreadView, error) {
	var rows []db.AssistantThread
	if err := gdb.Order("updated_at DESC, rowid DESC").Find(&rows).Error; err != nil {
		return nil, err
	}
	threads := make([]AssistantThreadView, 0, len(rows))
	for _, row := range rows {
		threads = append(threads, *assistantThreadView(row, nil))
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
	if err := gdb.Where("thread_id = ?", id).Order("created_at ASC").Find(&messages).Error; err != nil {
		return nil, err
	}
	return assistantThreadView(thread, messages), nil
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
	if err := gdb.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&message).Error; err != nil {
			return err
		}
		return tx.Model(&db.AssistantThread{}).Where("id = ?", threadID).Update("updated_at", now).Error
	}); err != nil {
		return nil, err
	}
	return assistantMessageView(message), nil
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

func assistantThreadView(thread db.AssistantThread, messages []db.AssistantMessage) *AssistantThreadView {
	view := &AssistantThreadView{
		ID:        thread.ID,
		Title:     thread.Title,
		CreatedAt: thread.CreatedAt,
		UpdatedAt: thread.UpdatedAt,
	}
	if messages == nil {
		view.Messages = nil
		return view
	}
	view.Messages = make([]AssistantMessageView, 0, len(messages))
	for _, message := range messages {
		view.Messages = append(view.Messages, *assistantMessageView(message))
	}
	return view
}

func assistantMessageView(message db.AssistantMessage) *AssistantMessageView {
	return &AssistantMessageView{
		ID:            message.ID,
		ThreadID:      message.ThreadID,
		Role:          message.Role,
		Content:       message.Content,
		ArtifactsJSON: message.ArtifactsJSON,
		CreatedAt:     message.CreatedAt,
	}
}
