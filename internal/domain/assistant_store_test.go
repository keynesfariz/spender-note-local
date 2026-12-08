package domain

import (
	"errors"
	"testing"

	"portspendernote/internal/db"
)

func TestAssistantStoreCreateAppendListAndDelete(t *testing.T) {
	gdb, err := db.OpenDatabase(":memory:", false)
	if err != nil {
		t.Fatalf("open db: %v", err)
	}

	first, err := CreateAssistantThread(gdb, "Spending review")
	if err != nil {
		t.Fatalf("create first thread: %v", err)
	}
	second, err := CreateAssistantThread(gdb, "Monthly comparison")
	if err != nil {
		t.Fatalf("create second thread: %v", err)
	}

	if _, err := AppendAssistantMessage(gdb, first.ID, "user", "What did I spend?", ""); err != nil {
		t.Fatalf("append user message: %v", err)
	}
	assistantArtifacts := `[{"toolSummary":"Checked transactions","deepLink":"/transactions"}]`
	if _, err := AppendAssistantMessage(gdb, first.ID, "assistant", "You spent 100.", assistantArtifacts); err != nil {
		t.Fatalf("append assistant message: %v", err)
	}

	thread, err := GetAssistantThread(gdb, first.ID)
	if err != nil {
		t.Fatalf("get thread: %v", err)
	}
	if len(thread.Messages) != 2 {
		t.Fatalf("expected 2 messages, got %d", len(thread.Messages))
	}
	if len(thread.Messages[0].Artifacts) != 0 || len(thread.Messages[1].Artifacts) != 1 ||
		thread.Messages[1].Artifacts[0].DeepLink != "/transactions" {
		t.Fatalf("artifacts were not decoded: %+v", thread.Messages)
	}
	var persisted db.AssistantMessage
	if err := gdb.Where("id = ?", thread.Messages[1].ID).First(&persisted).Error; err != nil {
		t.Fatalf("load persisted message: %v", err)
	}
	if persisted.ArtifactsJSON != assistantArtifacts {
		t.Fatalf("stored artifact JSON changed: %q", persisted.ArtifactsJSON)
	}

	if _, err := AppendAssistantMessage(gdb, second.ID, "user", "Latest activity", ""); err != nil {
		t.Fatalf("bump second thread: %v", err)
	}
	threads, err := ListAssistantThreads(gdb)
	if err != nil {
		t.Fatalf("list threads: %v", err)
	}
	if len(threads) != 2 || threads[0].ID != second.ID {
		t.Fatalf("expected most-recently-updated thread first, got %+v", threads)
	}

	if err := DeleteAssistantThread(gdb, first.ID); err != nil {
		t.Fatalf("delete thread: %v", err)
	}
	if _, err := GetAssistantThread(gdb, first.ID); err == nil {
		t.Fatal("expected deleted thread to be missing")
	} else {
		var notFound *NotFoundError
		if !errors.As(err, &notFound) {
			t.Fatalf("expected NotFoundError, got %T: %v", err, err)
		}
	}
}

func TestAssistantStoreMissingThreadErrors(t *testing.T) {
	gdb, err := db.OpenDatabase(":memory:", false)
	if err != nil {
		t.Fatalf("open db: %v", err)
	}

	if _, err := GetAssistantThread(gdb, "missing"); err == nil {
		t.Fatal("expected missing get to fail")
	} else {
		var notFound *NotFoundError
		if !errors.As(err, &notFound) {
			t.Fatalf("expected NotFoundError, got %T: %v", err, err)
		}
	}
	if _, err := AppendAssistantMessage(gdb, "missing", "user", "hello", ""); err == nil {
		t.Fatal("expected missing append to fail")
	} else {
		var notFound *NotFoundError
		if !errors.As(err, &notFound) {
			t.Fatalf("expected NotFoundError, got %T: %v", err, err)
		}
	}
}

func TestAssistantStoreGetUserMessageRequiresThreadAndUserRole(t *testing.T) {
	gdb, err := db.OpenDatabase(":memory:", false)
	if err != nil {
		t.Fatal(err)
	}
	first, err := CreateAssistantThread(gdb, "First")
	if err != nil {
		t.Fatal(err)
	}
	second, err := CreateAssistantThread(gdb, "Second")
	if err != nil {
		t.Fatal(err)
	}
	user, err := AppendAssistantMessage(gdb, first.ID, "user", "Original prompt", "")
	if err != nil {
		t.Fatal(err)
	}
	assistant, err := AppendAssistantMessage(gdb, first.ID, "assistant", "Answer", "")
	if err != nil {
		t.Fatal(err)
	}

	got, err := GetAssistantUserMessage(gdb, first.ID, user.ID)
	if err != nil || got.Content != "Original prompt" {
		t.Fatalf("get saved user prompt: got=%+v err=%v", got, err)
	}
	for _, tc := range []struct {
		threadID  string
		messageID string
	}{
		{first.ID, assistant.ID},
		{second.ID, user.ID},
		{first.ID, "missing"},
	} {
		if _, err := GetAssistantUserMessage(gdb, tc.threadID, tc.messageID); err == nil {
			t.Fatalf("expected message %q not to be a rerunnable user message in thread %q", tc.messageID, tc.threadID)
		} else {
			var notFound *NotFoundError
			if !errors.As(err, &notFound) {
				t.Fatalf("expected NotFoundError, got %T: %v", err, err)
			}
		}
	}
}

func TestAssistantStoreAutoTitlesNewChatOnFirstUserMessage(t *testing.T) {
	gdb, err := db.OpenDatabase(":memory:", false)
	if err != nil {
		t.Fatal(err)
	}
	thread, err := CreateAssistantThread(gdb, "")
	if err != nil {
		t.Fatal(err)
	}
	if thread.Title != "New chat" {
		t.Fatalf("expected default title New chat, got %q", thread.Title)
	}

	if _, err := AppendAssistantMessage(gdb, thread.ID, "user", "  Compare   this month\nwith last month  ", ""); err != nil {
		t.Fatal(err)
	}
	updated, err := GetAssistantThread(gdb, thread.ID)
	if err != nil {
		t.Fatal(err)
	}
	if updated.Title != "Compare this month with last month" {
		t.Fatalf("expected auto-derived title, got %q", updated.Title)
	}

	if _, err := AppendAssistantMessage(gdb, thread.ID, "user", "Follow up question", ""); err != nil {
		t.Fatal(err)
	}
	afterSecond, err := GetAssistantThread(gdb, thread.ID)
	if err != nil {
		t.Fatal(err)
	}
	if afterSecond.Title != "Compare this month with last month" {
		t.Fatalf("expected existing title to stay unchanged, got %q", afterSecond.Title)
	}

	longTitle := DeriveAssistantThreadTitle("Show me all untagged grocery and coffee transactions from the last ninety days please")
	if len([]rune(longTitle)) > 60 {
		t.Fatalf("expected truncated title <= 60 runes, got %d (%q)", len([]rune(longTitle)), longTitle)
	}
	if longTitle != "Show me all untagged grocery and coffee transactions from" {
		t.Fatalf("unexpected word-boundary truncation: %q", longTitle)
	}
}
