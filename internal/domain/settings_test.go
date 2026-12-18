package domain

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"

	"cashnote/internal/db"
)

func TestGetAppSettings_LiveModelsAndOfflineFallback(t *testing.T) {
	gdb, err := db.OpenDatabase(":memory:", false)
	if err != nil {
		t.Fatalf("open db: %v", err)
	}

	var probes atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/models" {
			http.NotFound(w, r)
			return
		}
		probes.Add(1)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"data": []map[string]string{{"id": "qwen2.5-3b"}, {"id": "gemma-3"}},
		})
	}))
	defer srv.Close()

	baseURL := srv.URL + "/v1/"
	model := "qwen2.5-3b"
	timeout := 30000
	res, err := UpdateLlmSettings(gdb, UpdateLlmInput{
		LlmBaseURL:   &baseURL,
		LlmModel:     &model,
		LlmTimeoutMs: &timeout,
	})
	if err != nil {
		t.Fatalf("update llm settings: %v", err)
	}
	if res["llm_base_url"] != srv.URL+"/v1" {
		t.Fatalf("expected trailing slash trimmed, got %v", res["llm_base_url"])
	}

	config, err := GetSavedSettings(gdb)
	if err != nil || config.LlmBaseURL != srv.URL+"/v1" {
		t.Fatalf("saved settings = %+v, %v", config, err)
	}
	locale, err := GetAppLocale(gdb)
	if err != nil || locale.Timezone != nil || locale.Currency != nil || locale.ThousandSeparator != "," || locale.DecimalSeparator != "." {
		t.Fatalf("initial locale = %+v, %v", locale, err)
	}
	if probes.Load() != 0 {
		t.Fatal("saved settings and locale must not probe the model server")
	}

	view, err := GetAppSettings(context.Background(), gdb, "")
	if err != nil {
		t.Fatalf("get settings: %v", err)
	}
	if !view.ServerReachable || len(view.AvailableModels) != 2 {
		t.Fatalf("expected reachable server with 2 models, got reachable=%v models=%v err=%v", view.ServerReachable, view.AvailableModels, view.ServerError)
	}

	// Offline probe must not fail GetAppSettings.
	srv.Close()
	offlineView, err := GetAppSettings(context.Background(), gdb, "")
	if err != nil {
		t.Fatalf("expected offline settings read to succeed, got %v", err)
	}
	if offlineView.ServerReachable || len(offlineView.AvailableModels) != 0 || offlineView.ServerError == nil {
		t.Fatalf("expected unreachable state with error message, got %+v", offlineView)
	}
}

func TestUpdateLlmSettings_Validation(t *testing.T) {
	gdb, err := db.OpenDatabase(":memory:", false)
	if err != nil {
		t.Fatalf("open db: %v", err)
	}

	badURL := "ftp://localhost:9931/v1"
	if _, err := UpdateLlmSettings(gdb, UpdateLlmInput{LlmBaseURL: &badURL}); err == nil {
		t.Fatalf("expected invalid scheme to be rejected")
	}

	badTimeout := 500
	if _, err := UpdateLlmSettings(gdb, UpdateLlmInput{LlmTimeoutMs: &badTimeout}); err == nil {
		t.Fatalf("expected timeout < 1000ms to be rejected")
	}
}

func TestUpdateLlmSettings_AssistantOverrideRoundTrip(t *testing.T) {
	gdb, err := db.OpenDatabase(":memory:", false)
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	defaultModel := "default-model"
	assistantModel := "assistant-model"
	if _, err := UpdateLlmSettings(gdb, UpdateLlmInput{
		LlmModel:          &defaultModel,
		LlmAssistantModel: &assistantModel,
	}); err != nil {
		t.Fatalf("update assistant settings: %v", err)
	}
	saved, err := GetSavedSettings(gdb)
	if err != nil {
		t.Fatalf("load saved settings: %v", err)
	}
	if saved.LlmAssistantModel != assistantModel {
		t.Fatalf("expected assistant model %q, got %q", assistantModel, saved.LlmAssistantModel)
	}
}

func TestAssistantLLMRuntimeOverrideAndFallback(t *testing.T) {
	gdb, err := db.OpenDatabase(":memory:", false)
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	defaultModel := "default-model"
	overrideModel := "assistant-model"
	if err := gdb.Model(&db.AppSetting{}).Where("id = 1").Updates(map[string]any{
		"llm_model":           &defaultModel,
		"llm_assistant_model": overrideModel,
	}).Error; err != nil {
		t.Fatalf("seed settings: %v", err)
	}

	runtime, err := LoadAssistantLLMRuntime(gdb)
	if err != nil {
		t.Fatalf("load assistant runtime: %v", err)
	}
	if runtime.Model != overrideModel {
		t.Fatalf("expected assistant override %q, got %q", overrideModel, runtime.Model)
	}

	if err := gdb.Model(&db.AppSetting{}).Where("id = 1").Update("llm_assistant_model", "").Error; err !=
		nil {
		t.Fatalf("clear assistant override: %v", err)
	}
	runtime, err = LoadAssistantLLMRuntime(gdb)
	if err != nil {
		t.Fatalf("load fallback runtime: %v", err)
	}
	if runtime.Model != defaultModel {
		t.Fatalf("expected default fallback %q, got %q", defaultModel, runtime.Model)
	}

	if err := gdb.Model(&db.AppSetting{}).Where("id = 1").Update("llm_model", nil).Error; err != nil {
		t.Fatalf("clear default model: %v", err)
	}
	if _, err := LoadAssistantLLMRuntime(gdb); err == nil {
		t.Fatal("expected clear configuration error when both models are empty")
	}
}

func TestUpdateLocaleSettings_NumberSeparators(t *testing.T) {
	gdb, err := db.OpenDatabase(":memory:", false)
	if err != nil {
		t.Fatalf("open db: %v", err)
	}

	strPtr := func(v string) *string { return &v }

	// Seed initial locale and lock currency by creating an account.
	if _, err := UpdateLocaleSettings(gdb, UpdateLocaleInput{
		CountryCode: "ID",
		Timezone:    strPtr("Asia/Jakarta"),
		Currency:    strPtr("IDR"),
	}); err != nil {
		t.Fatalf("seed locale: %v", err)
	}
	if err := gdb.Create(&db.Account{
		ID:                    "acct-lock",
		Name:                  "Checking",
		Type:                  "debit_card",
		Currency:              "IDR",
		InitialBalanceAsOfUtc: "2026-11-23T00:00:00Z",
		Status:                "confirmed",
		CreatedAtUtc:          "2026-11-23T00:00:00Z",
	}).Error; err != nil {
		t.Fatalf("seed account: %v", err)
	}

	validPairs := [][2]string{
		{" ", "."},
		{"'", ","},
		{"", "."},
		{".", ","},
		{",", "."},
	}
	for _, pair := range validPairs {
		res, err := UpdateLocaleSettings(gdb, UpdateLocaleInput{
			CountryCode:       "ID",
			Timezone:          strPtr("Asia/Jakarta"),
			Currency:          strPtr("IDR"),
			ThousandSeparator: strPtr(pair[0]),
			DecimalSeparator:  strPtr(pair[1]),
		})
		if err != nil {
			t.Fatalf("expected valid pair %q/%q to succeed even when currencyLocked, got %v", pair[0], pair[1], err)
		}
		if res["thousand_separator"] != pair[0] || res["decimal_separator"] != pair[1] {
			t.Fatalf("unexpected response for %q/%q: %+v", pair[0], pair[1], res)
		}
		locale, err := GetAppLocale(gdb)
		if err != nil || locale.ThousandSeparator != pair[0] || locale.DecimalSeparator != pair[1] {
			t.Fatalf("GetAppLocale after %q/%q = %+v, %v", pair[0], pair[1], locale, err)
		}
	}

	// Partial update omitting separator fields preserves existing saved separators.
	if _, err := UpdateLocaleSettings(gdb, UpdateLocaleInput{
		CountryCode:       "ID",
		Timezone:          strPtr("Asia/Jakarta"),
		Currency:          strPtr("IDR"),
		ThousandSeparator: strPtr(" "),
		DecimalSeparator:  strPtr("."),
	}); err != nil {
		t.Fatalf("set space/dot: %v", err)
	}
	if _, err := UpdateLocaleSettings(gdb, UpdateLocaleInput{
		CountryCode: "ID",
		Timezone:    strPtr("Asia/Makassar"),
		Currency:    strPtr("IDR"),
	}); err != nil {
		t.Fatalf("partial locale update: %v", err)
	}
	locale, err := GetAppLocale(gdb)
	if err != nil || locale.ThousandSeparator != " " || locale.DecimalSeparator != "." {
		t.Fatalf("expected partial update to preserve ' ' and '.', got %+v, %v", locale, err)
	}

	// Invalid characters and colliding pairs must be rejected.
	invalidCases := []struct {
		name     string
		thousand string
		decimal  string
	}{
		{"unsupported thousand underscore", "_", "."},
		{"unsupported thousand minus", "-", "."},
		{"unsupported decimal space", ",", " "},
		{"colliding dot", ".", "."},
		{"colliding comma", ",", ","},
	}
	for _, tc := range invalidCases {
		if _, err := UpdateLocaleSettings(gdb, UpdateLocaleInput{
			CountryCode:       "ID",
			Timezone:          strPtr("Asia/Jakarta"),
			Currency:          strPtr("IDR"),
			ThousandSeparator: strPtr(tc.thousand),
			DecimalSeparator:  strPtr(tc.decimal),
		}); err == nil {
			t.Fatalf("%s: expected validation error, got nil", tc.name)
		}
	}
}
