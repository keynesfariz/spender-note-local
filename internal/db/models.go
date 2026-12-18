package db

import (
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type AppSetting struct {
	ID                int     `gorm:"column:id;primaryKey" json:"id"`
	CountryCode       *string `gorm:"column:country_code" json:"country_code"`
	Timezone          *string `gorm:"column:timezone" json:"timezone"`
	Currency          *string `gorm:"column:currency" json:"currency"`
	ThousandSeparator string  `gorm:"column:thousand_separator;not null;default:," json:"thousand_separator"`
	DecimalSeparator  string  `gorm:"column:decimal_separator;not null;default:." json:"decimal_separator"`
	LlmProvider       string  `gorm:"column:llm_provider;not null;default:openai_compatible" json:"llm_provider"`
	LlmBaseURL        string  `gorm:"column:llm_base_url;not null;default:http://localhost:9931/v1" json:"llm_base_url"`
	LlmModel          *string `gorm:"column:llm_model" json:"llm_model"`
	LlmAssistantModel string  `gorm:"column:llm_assistant_model;not null;default:" json:"llm_assistant_model"`
	LlmTimeoutMs      int     `gorm:"column:llm_timeout_ms;not null;default:60000" json:"llm_timeout_ms"`
	SyncBatchLimit    int     `gorm:"column:sync_batch_limit;not null;default:50" json:"sync_batch_limit"`
}

func (AppSetting) TableName() string { return "app_settings" }

type GmailOAuth struct {
	ID           int     `gorm:"column:id;primaryKey" json:"id"`
	Status       string  `gorm:"column:status;not null;default:disconnected" json:"status"`
	EmailAddress *string `gorm:"column:email_address" json:"email_address"`
	AccessToken  *string `gorm:"column:access_token" json:"-"`
	RefreshToken *string `gorm:"column:refresh_token" json:"-"`
	ExpiresAtUtc *string `gorm:"column:expires_at_utc" json:"expires_at_utc"`
	Scope        *string `gorm:"column:scope" json:"scope"`
}

func (GmailOAuth) TableName() string { return "gmail_oauth" }

type OAuthState struct {
	State        string `gorm:"column:state;primaryKey"`
	CodeVerifier string `gorm:"column:code_verifier;not null"`
	ExpiresAtUtc string `gorm:"column:expires_at_utc;not null"`
}

func (OAuthState) TableName() string { return "oauth_states" }

type Account struct {
	ID                    string `gorm:"column:id;primaryKey" json:"id"`
	Name                  string `gorm:"column:name;not null" json:"name"`
	Type                  string `gorm:"column:type;not null" json:"type"`
	Currency              string `gorm:"column:currency;not null" json:"currency"`
	InitialBalanceMinor   *int64 `gorm:"column:initial_balance_minor" json:"initial_balance_minor"`
	InitialBalanceAsOfUtc string `gorm:"column:initial_balance_as_of_utc;not null" json:"initial_balance_as_of_utc"`
	StatementDay          *int   `gorm:"column:statement_day" json:"statement_day"`
	Status                string `gorm:"column:status;not null;default:confirmed" json:"status"`
	CreatedAtUtc          string `gorm:"column:created_at_utc;not null" json:"created_at_utc"`
}

func (Account) TableName() string { return "accounts" }

type AccountIdentifier struct {
	ID           string `gorm:"column:id;primaryKey" json:"id"`
	AccountID    string `gorm:"column:account_id;not null" json:"account_id"`
	Value        string `gorm:"column:value;not null" json:"value"`
	CreatedAtUtc string `gorm:"column:created_at_utc;not null" json:"created_at_utc"`
}

func (AccountIdentifier) TableName() string { return "account_identifiers" }

type AccountReconciliation struct {
	ID                   string  `gorm:"column:id;primaryKey" json:"id"`
	AccountID            string  `gorm:"column:account_id;not null" json:"account_id"`
	Currency             string  `gorm:"column:currency;not null" json:"currency"`
	ComputedBalanceMinor int64   `gorm:"column:computed_balance_minor;not null" json:"computed_balance_minor"`
	ActualBalanceMinor   int64   `gorm:"column:actual_balance_minor;not null" json:"actual_balance_minor"`
	AdjustmentMinor      int64   `gorm:"column:adjustment_minor;not null" json:"adjustment_minor"`
	Note                 *string `gorm:"column:note" json:"note"`
	RecordedAtUtc        string  `gorm:"column:recorded_at_utc;not null" json:"recorded_at_utc"`
}

func (AccountReconciliation) TableName() string { return "account_reconciliations" }

type Sender struct {
	ID                 string  `gorm:"column:id;primaryKey" json:"id"`
	Email              string  `gorm:"column:email;not null;unique" json:"email"`
	RoleHint           string  `gorm:"column:role_hint;not null;default:auto" json:"role_hint"`
	DefaultAccountID   *string `gorm:"column:default_account_id" json:"default_account_id"`
	Enabled            int     `gorm:"column:enabled;not null;default:1" json:"enabled"`
	BackfillFromUtc    string  `gorm:"column:backfill_from_utc;not null" json:"backfill_from_utc"`
	LastInternalDateMs *int64  `gorm:"column:last_internal_date_ms" json:"last_internal_date_ms"`
	LastSyncAtUtc      *string `gorm:"column:last_sync_at_utc" json:"last_sync_at_utc"`
}

func (Sender) TableName() string { return "senders" }

type SyncRun struct {
	ID                         string  `gorm:"column:id;primaryKey" json:"id"`
	Status                     string  `gorm:"column:status;not null" json:"status"`
	Phase                      string  `gorm:"column:phase;not null" json:"phase"`
	LlmProvider                string  `gorm:"column:llm_provider;not null" json:"llm_provider"`
	LlmModel                   string  `gorm:"column:llm_model;not null" json:"llm_model"`
	FetchedCount               int     `gorm:"column:fetched_count;not null;default:0" json:"fetched_count"`
	CleanedCount               int     `gorm:"column:cleaned_count;not null;default:0" json:"cleaned_count"`
	ImportedCount              int     `gorm:"column:imported_count;not null;default:0" json:"imported_count"`
	MergedCount                int     `gorm:"column:merged_count;not null;default:0" json:"merged_count"`
	SkippedCount               int     `gorm:"column:skipped_count;not null;default:0" json:"skipped_count"`
	FailedCount                int     `gorm:"column:failed_count;not null;default:0" json:"failed_count"`
	HasMoreEmails              int     `gorm:"column:has_more_emails;not null;default:0" json:"has_more_emails"`
	ProvisionalAccountsCreated int     `gorm:"column:provisional_accounts_created;not null;default:0" json:"provisional_accounts_created"`
	ErrorMessage               *string `gorm:"column:error_message" json:"error_message"`
	StartedAtUtc               string  `gorm:"column:started_at_utc;not null" json:"started_at_utc"`
	FinishedAtUtc              *string `gorm:"column:finished_at_utc" json:"finished_at_utc"`
}

func (SyncRun) TableName() string { return "sync_runs" }

type RawEmail struct {
	ID             string  `gorm:"column:id;primaryKey" json:"id"`
	GmailMessageID string  `gorm:"column:gmail_message_id;not null;unique" json:"gmail_message_id"`
	SenderID       *string `gorm:"column:sender_id" json:"sender_id"`
	FromAddress    string  `gorm:"column:from_address;not null" json:"from_address"`
	Subject        string  `gorm:"column:subject;not null" json:"subject"`
	CleanedText    string  `gorm:"column:cleaned_text;not null" json:"cleaned_text"`
	InternalDateMs int64   `gorm:"column:internal_date_ms;not null" json:"internal_date_ms"`
	ReceivedAtUtc  string  `gorm:"column:received_at_utc;not null" json:"received_at_utc"`
	Status         string  `gorm:"column:status;not null" json:"status"`
	ErrorMessage   *string `gorm:"column:error_message" json:"error_message"`
}

func (RawEmail) TableName() string { return "raw_emails" }

type EmailExtraction struct {
	ID                   string  `gorm:"column:id;primaryKey" json:"id"`
	EmailID              string  `gorm:"column:email_id;not null;unique" json:"email_id"`
	EmailKind            string  `gorm:"column:email_kind;not null" json:"email_kind"`
	AmountMinor          *int64  `gorm:"column:amount_minor" json:"amount_minor"`
	Currency             *string `gorm:"column:currency" json:"currency"`
	OccurredAtUtc        *string `gorm:"column:occurred_at_utc" json:"occurred_at_utc"`
	MerchantRaw          *string `gorm:"column:merchant_raw" json:"merchant_raw"`
	Category             *string `gorm:"column:category" json:"category"`
	PaymentMethodRaw     *string `gorm:"column:payment_method_raw" json:"payment_method_raw"`
	BankAccountHint      *string `gorm:"column:bank_account_hint" json:"bank_account_hint"`
	LlmAccountID         *string `gorm:"column:llm_account_id" json:"llm_account_id"`
	ReferenceCode        *string `gorm:"column:reference_code" json:"reference_code"`
	ExtractionModel      string  `gorm:"column:extraction_model;not null" json:"extraction_model"`
	RawLlmJSON           string  `gorm:"column:raw_llm_json;not null" json:"raw_llm_json"`
	AccountTypeGuess     *string `gorm:"column:account_type_guess" json:"account_type_guess"`
	TriageSignatureKey   *string `gorm:"column:triage_signature_key" json:"triage_signature_key"`
	TriageSubjectPattern *string `gorm:"column:triage_subject_pattern" json:"triage_subject_pattern"`
	TriageBodyCue        *string `gorm:"column:triage_body_cue" json:"triage_body_cue"`
	TriageState          *string `gorm:"column:triage_state" json:"triage_state"`
}

func (EmailExtraction) TableName() string { return "email_extractions" }

func ReplaceEmailExtraction(tx *gorm.DB, extraction EmailExtraction) error {
	return tx.Clauses(clause.Insert{Modifier: "OR REPLACE"}).Create(&extraction).Error
}

type SenderTriagePolicy struct {
	ID             string `gorm:"column:id;primaryKey" json:"id"`
	SenderEmail    string `gorm:"column:sender_email;not null" json:"sender_email"`
	SignatureKey   string `gorm:"column:signature_key;not null" json:"signature_key"`
	SubjectPattern string `gorm:"column:subject_pattern;not null" json:"subject_pattern"`
	BodyCue        string `gorm:"column:body_cue;not null;default:''" json:"body_cue"`
	Action         string `gorm:"column:action;not null" json:"action"`
	CreatedAtUtc   string `gorm:"column:created_at_utc;not null" json:"created_at_utc"`
	UpdatedAtUtc   string `gorm:"column:updated_at_utc;not null" json:"updated_at_utc"`
}

func (SenderTriagePolicy) TableName() string { return "sender_triage_policies" }

type Transaction struct {
	ID                     string  `gorm:"column:id;primaryKey" json:"id"`
	SourceType             string  `gorm:"column:source_type;not null" json:"source_type"`
	Kind                   string  `gorm:"column:kind;not null;default:expense" json:"kind"`
	DestinationAccountID   *string `gorm:"column:destination_account_id" json:"destination_account_id"`
	DestinationAmountMinor *int64  `gorm:"column:destination_amount_minor" json:"destination_amount_minor"`
	DestinationCurrency    *string `gorm:"column:destination_currency" json:"destination_currency"`
	SourcePostedAtUtc      *string `gorm:"column:source_posted_at_utc" json:"source_posted_at_utc"`
	DestinationPostedAtUtc *string `gorm:"column:destination_posted_at_utc" json:"destination_posted_at_utc"`
	AccountID              *string `gorm:"column:account_id" json:"account_id"`
	AmountMinor            int64   `gorm:"column:amount_minor;not null" json:"amount_minor"`
	Currency               string  `gorm:"column:currency;not null" json:"currency"`
	OccurredAtUtc          string  `gorm:"column:occurred_at_utc;not null" json:"occurred_at_utc"`
	Remark                 string  `gorm:"column:remark;not null" json:"remark"`
	RemarkUserEdited       bool    `gorm:"column:remark_user_edited;not null;default:0" json:"remark_user_edited"`
	CategoryID             string  `gorm:"column:category_id;not null" json:"category_id"`
	AmbiguousSourceAmount  bool    `gorm:"column:ambiguous_source_amount;not null;default:false" json:"-"`
	ManualOverride         int     `gorm:"column:manual_override;not null;default:0" json:"manual_override"`
	Reviewed               int     `gorm:"column:reviewed;not null" json:"reviewed"`
	Note                   *string `gorm:"column:note" json:"note"`
	CreatedAtUtc           string  `gorm:"column:created_at_utc;not null" json:"created_at_utc"`
	UpdatedAtUtc           string  `gorm:"column:updated_at_utc;not null" json:"updated_at_utc"`
}

func (Transaction) TableName() string { return "transactions" }

type TransactionSource struct {
	ID            string  `gorm:"column:id;primaryKey" json:"id"`
	TransactionID string  `gorm:"column:transaction_id;not null" json:"transaction_id"`
	EmailID       string  `gorm:"column:email_id;not null;unique" json:"email_id"`
	Role          string  `gorm:"column:role;not null" json:"role"`
	MatchScore    float64 `gorm:"column:match_score;not null;default:1.0" json:"match_score"`
	MatchState    string  `gorm:"column:match_state;not null" json:"match_state"`
}

func (TransactionSource) TableName() string { return "transaction_sources" }

type Category struct {
	ID             string `gorm:"column:id;primaryKey" json:"id"`
	Name           string `gorm:"column:name;not null" json:"name"`
	NormalizedName string `gorm:"column:normalized_name;not null;unique" json:"-"`
	Icon           string `gorm:"column:icon;not null" json:"icon"`
	IsSystem       int    `gorm:"column:is_system;not null;default:0" json:"is_system"`
	SortOrder      int    `gorm:"column:sort_order;not null;default:0" json:"sort_order"`
	CreatedAtUtc   string `gorm:"column:created_at_utc;not null" json:"created_at_utc"`
}

func (Category) TableName() string { return "categories" }

type Tag struct {
	ID             string `gorm:"column:id;primaryKey" json:"id"`
	Name           string `gorm:"column:name;not null" json:"name"`
	NormalizedName string `gorm:"column:normalized_name;not null;unique" json:"-"`
	CreatedAtUtc   string `gorm:"column:created_at_utc;not null" json:"created_at_utc"`
}

func (Tag) TableName() string { return "tags" }

type TransactionTag struct {
	TransactionID string `gorm:"column:transaction_id;primaryKey" json:"transaction_id"`
	TagID         string `gorm:"column:tag_id;primaryKey" json:"tag_id"`
	CreatedAtUtc  string `gorm:"column:created_at_utc;not null" json:"created_at_utc"`
}

func (TransactionTag) TableName() string { return "transaction_tags" }

type AssistantThread struct {
	ID        string `gorm:"column:id;primaryKey" json:"id"`
	Title     string `gorm:"column:title;not null" json:"title"`
	CreatedAt string `gorm:"column:created_at;not null" json:"created_at"`
	UpdatedAt string `gorm:"column:updated_at;not null" json:"updated_at"`
}

func (AssistantThread) TableName() string { return "assistant_threads" }

type AssistantMessage struct {
	ID            string `gorm:"column:id;primaryKey" json:"id"`
	ThreadID      string `gorm:"column:thread_id;not null" json:"thread_id"`
	Role          string `gorm:"column:role;not null" json:"role"`
	Content       string `gorm:"column:content;not null" json:"content"`
	ArtifactsJSON string `gorm:"column:artifacts_json;not null;default:" json:"artifacts_json"`
	CreatedAt     string `gorm:"column:created_at;not null" json:"created_at"`
}

func (AssistantMessage) TableName() string { return "assistant_messages" }
