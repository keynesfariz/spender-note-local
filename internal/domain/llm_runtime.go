package domain

import (
	"context"
	"errors"
	"strings"
	"time"

	"gorm.io/gorm"

	"portspendernote/internal/db"
	"portspendernote/internal/llm"
)

// LLMAdapter is the seam between domain workflows and the LLM transport.
// *llm.Client satisfies this interface in production; tests can pass an in-memory fake.
type LLMAdapter interface {
	Preflight(ctx context.Context, model string) error
	ExtractTransaction(ctx context.Context, model string, input llm.ExtractInput) (*llm.ExtractResult, error)
	EnrichTransaction(ctx context.Context, model string, input llm.EnrichInput) (*llm.EnrichResult, error)
}

// LLMRuntime owns validated LLM settings, locale/timezone normalization,
// country-pack prompt rules, and the active LLMAdapter.
type LLMRuntime struct {
	Adapter      LLMAdapter
	Model        string
	BaseURL      string
	Timeout      time.Duration
	Timezone     string
	CountryCode  *string
	Currency     *string
	CountryRules []string
}

// LoadLLMRuntime reads and validates application LLM settings from SQLite,
// normalizes timezone and country-pack prompt rules, and binds an LLMAdapter
// (defaulting to llm.NewClient when adapter is nil).
func LoadLLMRuntime(gdb *gorm.DB, missingModelMessage string, adapter LLMAdapter) (*LLMRuntime, error) {
	return loadLLMRuntime(gdb, missingModelMessage, adapter, false)
}

func LoadAssistantLLMRuntime(gdb *gorm.DB) (*LLMRuntime, error) {
	return loadLLMRuntime(gdb, "Select a default or Assistant model in Settings.", nil, true)
}

func loadLLMRuntime(gdb *gorm.DB, missingModelMessage string, adapter LLMAdapter, assistant bool) (*LLMRuntime, error) {
	var settings db.AppSetting
	if err := gdb.First(&settings, 1).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, &ValidationError{Message: "Application settings row is missing."}
		}
		return nil, err
	}

	model := ""
	if assistant {
		model = strings.TrimSpace(settings.LlmAssistantModel)
	}
	if model == "" && settings.LlmModel != nil {
		model = strings.TrimSpace(*settings.LlmModel)
	}
	if model == "" {
		msg := strings.TrimSpace(missingModelMessage)
		if msg == "" {
			msg = "Select a model from your local LLM server in Settings."
		}
		return nil, &ValidationError{Message: msg}
	}

	baseURL, err := llm.NormalizeBaseURL(settings.LlmBaseURL)
	if err != nil {
		return nil, &ValidationError{Message: err.Error()}
	}

	timeout := time.Duration(settings.LlmTimeoutMs) * time.Millisecond
	if adapter == nil {
		client, err := llm.NewClient(baseURL, timeout)
		if err != nil {
			return nil, &ValidationError{Message: err.Error()}
		}
		adapter = client
	}

	userTimezone := "UTC"
	if settings.Timezone != nil {
		tz := strings.TrimSpace(*settings.Timezone)
		if tz != "" && !strings.EqualFold(tz, "Local") {
			userTimezone = tz
		}
	}

	var countryRules []string
	if settings.CountryCode != nil && strings.TrimSpace(*settings.CountryCode) != "" {
		if pack := FindCountryPackByCode(*settings.CountryCode); pack != nil {
			countryRules = pack.LlmPromptRules
		}
	}

	return &LLMRuntime{
		Adapter:      adapter,
		Model:        model,
		BaseURL:      baseURL,
		Timeout:      timeout,
		Timezone:     userTimezone,
		CountryCode:  settings.CountryCode,
		Currency:     settings.Currency,
		CountryRules: countryRules,
	}, nil
}

func (r *LLMRuntime) Preflight(ctx context.Context) error {
	return r.Adapter.Preflight(ctx, r.Model)
}

func (r *LLMRuntime) ExtractTransaction(ctx context.Context, input llm.ExtractInput) (*llm.ExtractResult, error) {
	return r.Adapter.ExtractTransaction(ctx, r.Model, input)
}

func (r *LLMRuntime) EnrichTransaction(ctx context.Context, input llm.EnrichInput) (*llm.EnrichResult, error) {
	return r.Adapter.EnrichTransaction(ctx, r.Model, input)
}
