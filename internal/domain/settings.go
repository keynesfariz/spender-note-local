package domain

import (
	"context"
	"errors"
	"fmt"
	"os"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"cashnote/internal/db"
	"cashnote/internal/llm"
)

var strictEmailRe = regexp.MustCompile(`^[^\s@]+@[^\s@]+\.[^\s@]+$`)

const (
	defaultThousandSeparator = ","
	defaultDecimalSeparator  = "."
)

var (
	thousandSeparators = []string{",", ".", " ", "'", ""}
	decimalSeparators  = []string{".", ","}
)

func isValidThousandSeparator(sep string) bool {
	return slices.Contains(thousandSeparators, sep)
}

func isValidDecimalSeparator(sep string) bool {
	return slices.Contains(decimalSeparators, sep)
}

func normalizeStoredSeparators(thousand, decimal string) (string, string) {
	if !isValidThousandSeparator(thousand) {
		thousand = defaultThousandSeparator
	}
	if !isValidDecimalSeparator(decimal) {
		decimal = defaultDecimalSeparator
	}
	if thousand == decimal {
		return defaultThousandSeparator, defaultDecimalSeparator
	}
	return thousand, decimal
}

func getNumberFormatConfig(gdb *gorm.DB) (string, string) {
	view, err := GetAppLocale(gdb)
	if err != nil {
		return defaultThousandSeparator, defaultDecimalSeparator
	}
	return view.ThousandSeparator, view.DecimalSeparator
}

type AppLocaleView struct {
	Timezone          *string `json:"timezone"`
	Currency          *string `json:"currency"`
	ThousandSeparator string  `json:"thousand_separator"`
	DecimalSeparator  string  `json:"decimal_separator"`
}

type SavedSettingsView struct {
	AppLocaleView
	CountryCode       *string             `json:"country_code"`
	LlmProvider       string              `json:"llm_provider"`
	LlmBaseURL        string              `json:"llm_base_url"`
	LlmModel          *string             `json:"llm_model"`
	LlmAssistantModel string              `json:"llm_assistant_model"`
	LlmTimeoutMs      int                 `json:"llm_timeout_ms"`
	SyncBatchLimit    int                 `json:"sync_batch_limit"`
	CurrencyLocked    bool                `json:"currencyLocked"`
	CountryCatalog    []CountryLocaleInfo `json:"countryCatalog"`
}

type ModelDiscoveryView struct {
	AvailableModels []string `json:"availableModels"`
	ServerReachable bool     `json:"serverReachable"`
	ServerError     *string  `json:"serverError"`
}

type AppSettingsView struct {
	SavedSettingsView
	ModelDiscoveryView
}

type GmailStatusView struct {
	Status          string  `json:"status"`
	EmailAddress    *string `json:"email_address"`
	ExpiresAtUtc    *string `json:"expires_at_utc"`
	Scope           *string `json:"scope"`
	OAuthConfigured bool    `json:"oauthConfigured"`
	// LegacyDatabaseWarning is non-empty when the opened default
	// database is still empty while a pre-rename spender.db sits
	// beside it; see internal/db.LegacyDatabaseWarning.
	LegacyDatabaseWarning string `json:"legacy_database_warning,omitempty"`
}

func IsCurrencyLocked(gdb *gorm.DB) bool {
	var acctCnt int64
	if err := gdb.Model(&db.Account{}).Count(&acctCnt).Error; err != nil {
		return false
	}
	if acctCnt > 0 {
		return true
	}
	var txCnt int64
	if err := gdb.Model(&db.Transaction{}).Count(&txCnt).Error; err != nil {
		return false
	}
	return txCnt > 0
}

func GetAppLocale(gdb *gorm.DB) (AppLocaleView, error) {
	var row db.AppSetting
	if err := gdb.Select("timezone, currency, thousand_separator, decimal_separator").First(&row, 1).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return AppLocaleView{
				ThousandSeparator: defaultThousandSeparator,
				DecimalSeparator:  defaultDecimalSeparator,
			}, nil
		}
		return AppLocaleView{}, err
	}
	thousandSep, decimalSep := normalizeStoredSeparators(row.ThousandSeparator, row.DecimalSeparator)
	return AppLocaleView{
		Timezone:          row.Timezone,
		Currency:          row.Currency,
		ThousandSeparator: thousandSep,
		DecimalSeparator:  decimalSep,
	}, nil
}

func settingsModelBaseURL(raw string) string {
	baseURL := strings.TrimSpace(raw)
	if baseURL == "" {
		return db.DefaultLlmBaseURL
	}
	return baseURL
}

func GetSavedSettings(gdb *gorm.DB) (*SavedSettingsView, error) {
	var row db.AppSetting
	if err := gdb.First(&row, 1).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, &NotFoundError{Message: "Application settings row is missing"}
		}
		return nil, err
	}
	thousandSep, decimalSep := normalizeStoredSeparators(row.ThousandSeparator, row.DecimalSeparator)
	return &SavedSettingsView{
		AppLocaleView: AppLocaleView{
			Timezone:          row.Timezone,
			Currency:          row.Currency,
			ThousandSeparator: thousandSep,
			DecimalSeparator:  decimalSep,
		},
		CountryCode:       row.CountryCode,
		LlmProvider:       row.LlmProvider,
		LlmBaseURL:        settingsModelBaseURL(row.LlmBaseURL),
		LlmModel:          row.LlmModel,
		LlmAssistantModel: row.LlmAssistantModel,
		LlmTimeoutMs:      row.LlmTimeoutMs,
		SyncBatchLimit:    row.SyncBatchLimit,
		CurrencyLocked:    IsCurrencyLocked(gdb),
		CountryCatalog:    ListCountryCatalog(),
	}, nil
}

func discoverModels(ctx context.Context, baseURL string) ModelDiscoveryView {
	result := ModelDiscoveryView{AvailableModels: []string{}}
	probeCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	client, err := llm.NewClient(baseURL, 2*time.Second)
	if err == nil {
		var models []string
		models, err = client.ListModels(probeCtx)
		if err == nil {
			result.AvailableModels = models
			result.ServerReachable = true
			return result
		}
	}
	message := err.Error()
	result.ServerError = &message
	return result
}

func GetModelDiscovery(ctx context.Context, gdb *gorm.DB, baseURL string) (ModelDiscoveryView, error) {
	target := strings.TrimSpace(baseURL)
	if target == "" {
		var row db.AppSetting
		if err := gdb.Select("llm_base_url").First(&row, 1).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return ModelDiscoveryView{}, &NotFoundError{Message: "Application settings row is missing"}
			}
			return ModelDiscoveryView{}, err
		}
		target = settingsModelBaseURL(row.LlmBaseURL)
	}
	return discoverModels(ctx, target), nil
}

func GetAppSettings(ctx context.Context, gdb *gorm.DB, probeBaseURLOverride string) (*AppSettingsView, error) {
	saved, err := GetSavedSettings(gdb)
	if err != nil {
		return nil, err
	}
	target := strings.TrimSpace(probeBaseURLOverride)
	if target == "" {
		target = saved.LlmBaseURL
	}
	return &AppSettingsView{SavedSettingsView: *saved, ModelDiscoveryView: discoverModels(ctx, target)}, nil
}

type UpdateLocaleInput struct {
	CountryCode       string  `json:"country_code"`
	Timezone          *string `json:"timezone"`
	Currency          *string `json:"currency"`
	ThousandSeparator *string `json:"thousand_separator"`
	DecimalSeparator  *string `json:"decimal_separator"`
}

func resolveLocaleSeparators(current db.AppSetting, input UpdateLocaleInput) (string, string, error) {
	thousandSep, decimalSep := normalizeStoredSeparators(current.ThousandSeparator, current.DecimalSeparator)
	if input.ThousandSeparator != nil {
		if !isValidThousandSeparator(*input.ThousandSeparator) {
			return "", "", &ValidationError{Message: fmt.Sprintf("Unsupported thousand separator: %q", *input.ThousandSeparator)}
		}
		thousandSep = *input.ThousandSeparator
	}
	if input.DecimalSeparator != nil {
		if !isValidDecimalSeparator(*input.DecimalSeparator) {
			return "", "", &ValidationError{Message: fmt.Sprintf("Unsupported decimal separator: %q", *input.DecimalSeparator)}
		}
		decimalSep = *input.DecimalSeparator
	}
	if thousandSep == decimalSep {
		return "", "", &ValidationError{Message: "Thousand separator and decimal separator must be different."}
	}
	return thousandSep, decimalSep, nil
}

func UpdateLocaleSettings(gdb *gorm.DB, input UpdateLocaleInput) (map[string]string, error) {
	country := FindCountryByCode(input.CountryCode)
	if country == nil {
		return nil, &ValidationError{Message: fmt.Sprintf("Unsupported country code: %s", input.CountryCode)}
	}

	tz := country.DefaultTimezone
	if input.Timezone != nil && strings.TrimSpace(*input.Timezone) != "" {
		tz = strings.TrimSpace(*input.Timezone)
	}
	if _, err := LoadTimezone(tz); err != nil {
		return nil, err
	}

	rawCurrency := country.Currency
	if input.Currency != nil && strings.TrimSpace(*input.Currency) != "" {
		rawCurrency = *input.Currency
	}
	currency, err := NormalizeCurrencyCode(rawCurrency)
	if err != nil {
		return nil, err
	}

	var savedThousand, savedDecimal string
	err = gdb.Transaction(func(tx *gorm.DB) error {
		var current db.AppSetting
		if err := tx.First(&current, 1).Error; err != nil {
			return err
		}
		if current.Currency != nil && *current.Currency != currency && IsCurrencyLocked(tx) {
			return &ConflictError{Message: "Currency cannot be changed once accounts or transactions exist."}
		}
		thousandSep, decimalSep, sepErr := resolveLocaleSeparators(current, input)
		if sepErr != nil {
			return sepErr
		}
		savedThousand = thousandSep
		savedDecimal = decimalSep
		return tx.Model(&db.AppSetting{}).Where("id = 1").Updates(map[string]any{
			"country_code":       country.Code,
			"timezone":           tz,
			"currency":           currency,
			"thousand_separator": thousandSep,
			"decimal_separator":  decimalSep,
		}).Error
	})
	if err != nil {
		return nil, err
	}

	return map[string]string{
		"country_code":       country.Code,
		"timezone":           tz,
		"currency":           currency,
		"thousand_separator": savedThousand,
		"decimal_separator":  savedDecimal,
	}, nil
}

type UpdateLlmInput struct {
	LlmBaseURL        *string `json:"llm_base_url"`
	LlmModel          *string `json:"llm_model"`
	LlmAssistantModel *string `json:"llm_assistant_model"`
	LlmTimeoutMs      *int    `json:"llm_timeout_ms"`
}

func UpdateLlmSettings(gdb *gorm.DB, input UpdateLlmInput) (map[string]any, error) {
	rawBaseURL := ""
	if input.LlmBaseURL != nil {
		rawBaseURL = *input.LlmBaseURL
	}
	normalizedBaseURL, err := llm.NormalizeBaseURL(rawBaseURL)
	if err != nil {
		return nil, err
	}

	var normalizedModel *string
	if input.LlmModel != nil {
		trimmed := strings.TrimSpace(*input.LlmModel)
		if trimmed != "" {
			normalizedModel = &trimmed
		}
	}

	normalizedAssistantModel := ""
	if input.LlmAssistantModel != nil {
		normalizedAssistantModel = strings.TrimSpace(*input.LlmAssistantModel)
	}

	timeoutMs := 60000
	if input.LlmTimeoutMs != nil {
		timeoutMs = *input.LlmTimeoutMs
	}
	if timeoutMs < 1000 || timeoutMs > 600000 {
		return nil, &ValidationError{Message: "Timeout must be an integer between 1000 and 600000 ms."}
	}

	if err := gdb.Model(&db.AppSetting{}).Where("id = 1").Updates(map[string]any{
		"llm_provider":        "openai_compatible",
		"llm_base_url":        normalizedBaseURL,
		"llm_model":           normalizedModel,
		"llm_assistant_model": normalizedAssistantModel,
		"llm_timeout_ms":      timeoutMs,
	}).Error; err != nil {
		return nil, err
	}

	return map[string]any{
		"llm_provider":        "openai_compatible",
		"llm_base_url":        normalizedBaseURL,
		"llm_model":           normalizedModel,
		"llm_assistant_model": normalizedAssistantModel,
		"llm_timeout_ms":      timeoutMs,
	}, nil
}

func UpdateSyncSettings(gdb *gorm.DB, syncBatchLimit int) (map[string]int, error) {
	if syncBatchLimit < 1 || syncBatchLimit > 500 {
		return nil, &ValidationError{Message: "Sync batch limit must be an integer between 1 and 500."}
	}
	if err := gdb.Model(&db.AppSetting{}).Where("id = 1").Update("sync_batch_limit", syncBatchLimit).Error; err != nil {
		return nil, err
	}
	return map[string]int{"sync_batch_limit": syncBatchLimit}, nil
}

func isValidRoleHint(role string) bool {
	return role == "auto" || role == "card_charge" || role == "receipt"
}

func ListSenders(gdb *gorm.DB) ([]db.Sender, error) {
	senders := []db.Sender{}
	if err := gdb.Order("email ASC").Find(&senders).Error; err != nil {
		return nil, err
	}
	return senders, nil
}

type CreateSenderInput struct {
	Email            string  `json:"email"`
	RoleHint         *string `json:"role_hint"`
	DefaultAccountID *string `json:"default_account_id"`
	Enabled          *bool   `json:"enabled"`
	BackfillFromUtc  *string `json:"backfill_from_utc"`
}

func CreateSender(gdb *gorm.DB, input CreateSenderInput) (*db.Sender, error) {
	email := strings.ToLower(strings.TrimSpace(input.Email))
	if !strictEmailRe.MatchString(email) {
		return nil, &ValidationError{Message: "Enter a valid sender email address."}
	}

	roleHint := "auto"
	if input.RoleHint != nil && *input.RoleHint != "" {
		roleHint = *input.RoleHint
	}
	if !isValidRoleHint(roleHint) {
		return nil, &ValidationError{Message: fmt.Sprintf("Invalid sender role hint: %s", roleHint)}
	}

	var settings db.AppSetting
	if err := gdb.First(&settings, 1).Error; err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, err
	}
	tz := "UTC"
	if settings.Timezone != nil && *settings.Timezone != "" {
		tz = *settings.Timezone
	}

	backfillFromUtc := ""
	if input.BackfillFromUtc != nil && strings.TrimSpace(*input.BackfillFromUtc) != "" {
		backfillFromUtc = strings.TrimSpace(*input.BackfillFromUtc)
	} else {
		var err error
		backfillFromUtc, err = GetMonthStartUtc(GetCurrentMonthInTimezone(tz), tz)
		if err != nil {
			return nil, err
		}
	}
	if !IsValidUtcIsoSeconds(backfillFromUtc) {
		return nil, &ValidationError{Message: "Backfill date must be a valid UTC ISO-8601 timestamp."}
	}

	var defaultAccountID *string
	if input.DefaultAccountID != nil && strings.TrimSpace(*input.DefaultAccountID) != "" {
		trimmed := strings.TrimSpace(*input.DefaultAccountID)
		if err := AssertAccountExists(gdb, trimmed, "Selected default account does not exist."); err != nil {
			return nil, err
		}
		defaultAccountID = &trimmed
	}

	var dupCount int64
	if err := gdb.Model(&db.Sender{}).Where("email = ?", email).Count(&dupCount).Error; err != nil {
		return nil, err
	}
	if dupCount > 0 {
		return nil, &ConflictError{Message: fmt.Sprintf("Sender %s is already configured.", email)}
	}

	enabled := 1
	if input.Enabled != nil && !*input.Enabled {
		enabled = 0
	}

	sender := db.Sender{
		ID:               uuid.NewString(),
		Email:            email,
		RoleHint:         roleHint,
		DefaultAccountID: defaultAccountID,
		Enabled:          enabled,
		BackfillFromUtc:  backfillFromUtc,
	}
	if err := gdb.Create(&sender).Error; err != nil {
		return nil, err
	}
	return &sender, nil
}

type UpdateSenderInput struct {
	Email               *string `json:"email"`
	RoleHint            *string `json:"role_hint"`
	HasDefaultAccountID bool    `json:"-"`
	DefaultAccountID    *string `json:"default_account_id"`
	Enabled             *bool   `json:"enabled"`
	BackfillFromUtc     *string `json:"backfill_from_utc"`
}

func UpdateSender(gdb *gorm.DB, id string, patch UpdateSenderInput) (*db.Sender, error) {
	var updated db.Sender
	err := gdb.Transaction(func(tx *gorm.DB) error {
		var current db.Sender
		if err := tx.Where("id = ?", id).First(&current).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return &NotFoundError{Message: "Sender not found."}
			}
			return err
		}

		email := current.Email
		if patch.Email != nil {
			email = strings.ToLower(strings.TrimSpace(*patch.Email))
		}
		if !strictEmailRe.MatchString(email) {
			return &ValidationError{Message: "Enter a valid sender email address."}
		}
		if email != current.Email {
			var dupCnt int64
			if err := tx.Model(&db.Sender{}).Where("email = ? AND id != ?", email, id).Count(&dupCnt).Error; err != nil {
				return err
			}
			if dupCnt > 0 {
				return &ConflictError{Message: fmt.Sprintf("Sender %s is already configured.", email)}
			}
		}

		roleHint := current.RoleHint
		if patch.RoleHint != nil {
			roleHint = *patch.RoleHint
		}
		if !isValidRoleHint(roleHint) {
			return &ValidationError{Message: fmt.Sprintf("Invalid sender role hint: %s", roleHint)}
		}

		defaultAccountID := current.DefaultAccountID
		if patch.HasDefaultAccountID {
			if patch.DefaultAccountID != nil && strings.TrimSpace(*patch.DefaultAccountID) != "" {
				trimmed := strings.TrimSpace(*patch.DefaultAccountID)
				if err := AssertAccountExists(tx, trimmed, "Selected default account does not exist."); err != nil {
					return err
				}
				defaultAccountID = &trimmed
			} else {
				defaultAccountID = nil
			}
		}

		enabled := current.Enabled
		if patch.Enabled != nil {
			if *patch.Enabled {
				enabled = 1
			} else {
				enabled = 0
			}
		}

		backfillFromUtc := current.BackfillFromUtc
		if patch.BackfillFromUtc != nil {
			backfillFromUtc = strings.TrimSpace(*patch.BackfillFromUtc)
		}
		if !IsValidUtcIsoSeconds(backfillFromUtc) {
			return &ValidationError{Message: "Backfill date must be a valid UTC ISO-8601 timestamp."}
		}

		nextCursorMs := current.LastInternalDateMs
		lastSyncAtUtc := current.LastSyncAtUtc
		if email != current.Email || backfillFromUtc < current.BackfillFromUtc {
			nextCursorMs = nil
		}
		if email != current.Email {
			lastSyncAtUtc = nil
		}

		if err := tx.Model(&db.Sender{}).Where("id = ?", id).Updates(map[string]any{
			"email":                 email,
			"role_hint":             roleHint,
			"default_account_id":    defaultAccountID,
			"enabled":               enabled,
			"backfill_from_utc":     backfillFromUtc,
			"last_internal_date_ms": nextCursorMs,
			"last_sync_at_utc":      lastSyncAtUtc,
		}).Error; err != nil {
			return err
		}

		return tx.Where("id = ?", id).First(&updated).Error
	})
	if err != nil {
		return nil, err
	}
	return &updated, nil
}

func DeleteSender(gdb *gorm.DB, id string) error {
	res := gdb.Where("id = ?", id).Delete(&db.Sender{})
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return &NotFoundError{Message: "Sender not found."}
	}
	return nil
}

func GetGmailStatus(gdb *gorm.DB) (*GmailStatusView, error) {
	var row db.GmailOAuth
	err := gdb.First(&row, 1).Error
	status := "disconnected"
	var emailAddr, expiresAt, scope *string
	if err == nil {
		status = row.Status
		emailAddr = row.EmailAddress
		expiresAt = row.ExpiresAtUtc
		scope = row.Scope
	}
	configured := strings.TrimSpace(os.Getenv("GOOGLE_CLIENT_ID")) != "" &&
		strings.TrimSpace(os.Getenv("GOOGLE_CLIENT_SECRET")) != ""
	return &GmailStatusView{
		Status:                status,
		EmailAddress:          emailAddr,
		ExpiresAtUtc:          expiresAt,
		Scope:                 scope,
		OAuthConfigured:       configured,
		LegacyDatabaseWarning: db.LegacyDatabaseWarning(gdb),
	}, nil
}
