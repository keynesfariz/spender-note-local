package domain

import (
	"context"
	"errors"
	"testing"

	"portspendernote/internal/db"
	"portspendernote/internal/llm"
)

type fakeLLMAdapter struct {
	preflightErr error
	extractRes   *llm.ExtractResult
	extractErr   error
	enrichRes    *llm.EnrichResult
	enrichErr    error

	lastModel       string
	lastEnrichInput llm.EnrichInput
}

func (f *fakeLLMAdapter) Preflight(_ context.Context, model string) error {
	f.lastModel = model
	return f.preflightErr
}

func (f *fakeLLMAdapter) ExtractTransaction(_ context.Context, model string, _ llm.ExtractInput) (*llm.ExtractResult, error) {
	f.lastModel = model
	return f.extractRes, f.extractErr
}

func (f *fakeLLMAdapter) EnrichTransaction(_ context.Context, model string, input llm.EnrichInput) (*llm.EnrichResult, error) {
	f.lastModel = model
	f.lastEnrichInput = input
	return f.enrichRes, f.enrichErr
}

func TestLoadLLMRuntime_NormalizesSettingsAndAcceptsFakeAdapter(t *testing.T) {
	gdb := openDomainTestDB(t)

	if err := gdb.Model(&db.AppSetting{}).Where("id = 1").Update("llm_model", nil).Error; err != nil {
		t.Fatalf("clear model: %v", err)
	}
	if _, err := LoadLLMRuntime(gdb, "Custom missing model message.", &fakeLLMAdapter{}); err == nil {
		t.Fatal("expected ValidationError when model is missing")
	} else {
		var ve *ValidationError
		if !errors.As(err, &ve) || ve.Message != "Custom missing model message." {
			t.Fatalf("got err=%v, want ValidationError with custom message", err)
		}
	}

	if err := gdb.Model(&db.AppSetting{}).Where("id = 1").Updates(map[string]any{
		"llm_model":    "  qwen-test  ",
		"llm_base_url": "http://localhost:9931/v1/",
		"timezone":     "Local",
	}).Error; err != nil {
		t.Fatalf("update settings: %v", err)
	}

	fake := &fakeLLMAdapter{}
	rt, err := LoadLLMRuntime(gdb, "", fake)
	if err != nil {
		t.Fatalf("LoadLLMRuntime: %v", err)
	}
	if rt.Model != "qwen-test" {
		t.Fatalf("Model=%q, want qwen-test", rt.Model)
	}
	if rt.BaseURL != "http://localhost:9931/v1" {
		t.Fatalf("BaseURL=%q, want trimmed URL", rt.BaseURL)
	}
	if rt.Timezone != "UTC" {
		t.Fatalf("Timezone=%q, want UTC", rt.Timezone)
	}
	if rt.Adapter != fake {
		t.Fatal("expected injected fake adapter to be bound on runtime")
	}
}
