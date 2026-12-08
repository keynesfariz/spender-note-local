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

	if _, err := AppendAssistantMessage(gdb, first.ID, "user", "What did I spend?", `{"source":"test"}`); err != nil {
		t.Fatalf("append user message: %v", err)
	}
	if _, err := AppendAssistantMessage(gdb, first.ID, "assistant", "You spent 100.", `{"deepLink":"/transactions"}`); err != nil {
		t.Fatalf("append assistant message: %v", err)
	}

	thread, err := GetAssistantThread(gdb, first.ID)
	if err != nil {
		t.Fatalf("get thread: %v", err)
	}
	if len(thread.Messages) != 2 {
		t.Fatalf("expected 2 messages, got %d", len(thread.Messages))
	}
	if thread.Messages[0].ArtifactsJSON != `{"source":"test"}` || thread.Messages[1].ArtifactsJSON != `{"deepLink":"/transactions"}` {
		t.Fatalf("artifacts_json changed: %+v", thread.Messages)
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
