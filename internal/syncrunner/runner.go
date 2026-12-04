package syncrunner

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"portspendernote/internal/db"
	"portspendernote/internal/domain"
	"portspendernote/internal/gmail"
	"portspendernote/internal/llm"
)

type SyncStatusView struct {
	LatestRun               *db.SyncRun `json:"latestRun"`
	IsRunning               bool        `json:"isRunning"`
	PendingEmailCount       int64       `json:"pendingEmailCount"`
	FailedEmailCount        int64       `json:"failedEmailCount"`
	ProvisionalAccountCount int64       `json:"provisionalAccountCount"`
}

type activeHandle struct {
	runID  string
	cancel context.CancelFunc
	done   chan struct{}
}

// GmailAdapter is the seam between sync orchestration and Gmail OAuth/message fetching.
type GmailAdapter interface {
	GetValidAccessToken(ctx context.Context, gdb *gorm.DB, forceRefresh bool) (string, error)
	FetchSenderMessages(ctx context.Context, params gmail.FetchSenderMessagesParams) (*gmail.FetchSenderMessagesResult, error)
	MarkAccessTokenExpired(gdb *gorm.DB, expiredToken string) error
}

type defaultGmailAdapter struct{}

func (defaultGmailAdapter) GetValidAccessToken(ctx context.Context, gdb *gorm.DB, forceRefresh bool) (string, error) {
	return gmail.GetValidAccessToken(ctx, gdb, forceRefresh)
}

func (defaultGmailAdapter) FetchSenderMessages(ctx context.Context, params gmail.FetchSenderMessagesParams) (*gmail.FetchSenderMessagesResult, error) {
	return gmail.FetchSenderMessages(ctx, params)
}

func (defaultGmailAdapter) MarkAccessTokenExpired(gdb *gorm.DB, expiredToken string) error {
	return gmail.MarkAccessTokenExpired(gdb, expiredToken)
}

// Runner owns sync lifecycle state and external I/O adapters (Gmail and LLM).
type Runner struct {
	gmail GmailAdapter
	llm   domain.LLMAdapter

	activeMu sync.Mutex
	active   *activeHandle
}

// NewRunner constructs a Runner with explicit Gmail and LLM adapters.
// Nil gmailAdapter defaults to internal/gmail; nil llmAdapter defaults to
// llm.NewClient constructed from AppSetting on each run.
func NewRunner(gmailAdapter GmailAdapter, llmAdapter domain.LLMAdapter) *Runner {
	if gmailAdapter == nil {
		gmailAdapter = defaultGmailAdapter{}
	}
	return &Runner{
		gmail: gmailAdapter,
		llm:   llmAdapter,
	}
}

var defaultRunner = NewRunner(nil, nil)

func (r *Runner) getActive() *activeHandle {
	r.activeMu.Lock()
	defer r.activeMu.Unlock()
	return r.active
}

var errAlreadySyncing = errors.New("A background sync is already running.")

func (r *Runner) assertNotSyncing(gdb *gorm.DB) error {
	if r.getActive() != nil {
		return errAlreadySyncing
	}
	var count int64
	if err := gdb.Model(&db.SyncRun{}).Where("status = 'running'").Count(&count).Error; err != nil {
		return err
	}
	if count > 0 {
		return errAlreadySyncing
	}
	return nil
}

func GetSyncStatus(gdb *gorm.DB) (*SyncStatusView, error) {
	return defaultRunner.GetSyncStatus(gdb)
}

func (r *Runner) GetSyncStatus(gdb *gorm.DB) (*SyncStatusView, error) {
	var latest db.SyncRun
	var latestPtr *db.SyncRun
	if err := gdb.Order("started_at_utc DESC, rowid DESC").First(&latest).Error; err == nil {
		latestPtr = &latest
	}

	var pendingCnt, failedCnt, provisionalAcctCnt int64
	gdb.Model(&db.RawEmail{}).Where("status = 'pending'").Count(&pendingCnt)
	gdb.Model(&db.RawEmail{}).Where("status = 'failed'").Count(&failedCnt)
	gdb.Model(&db.Account{}).Where("status = 'provisional'").Count(&provisionalAcctCnt)

	isRunning := r.getActive() != nil || (latestPtr != nil && latestPtr.Status == "running")
	return &SyncStatusView{
		LatestRun:               latestPtr,
		IsRunning:               isRunning,
		PendingEmailCount:       pendingCnt,
		FailedEmailCount:        failedCnt,
		ProvisionalAccountCount: provisionalAcctCnt,
	}, nil
}

type validatedConfig struct {
	CountryCode    *string
	Timezone       string
	Currency       string
	LlmProvider    string
	LLM            *domain.LLMRuntime
	SyncBatchLimit int
}

func (r *Runner) loadValidatedSettings(gdb *gorm.DB, requireCountryAndGmail bool) (*validatedConfig, error) {
	var s db.AppSetting
	if err := gdb.First(&s, 1).Error; err != nil {
		return nil, errors.New("Application settings are missing.")
	}

	if requireCountryAndGmail {
		if s.CountryCode == nil || *s.CountryCode == "" || s.Timezone == nil || *s.Timezone == "" || s.Currency == nil || *s.Currency == "" {
			return nil, errors.New("Configure your country, timezone, and currency in Settings before syncing.")
		}
		if domain.FindCountryByCode(*s.CountryCode) == nil {
			code := strings.ToUpper(strings.TrimSpace(*s.CountryCode))
			return nil, fmt.Errorf("Saved country %q is not available in countries/. Select an available country in Settings or add countries/%s.json before syncing.", code, code)
		}
		var g db.GmailOAuth
		_ = gdb.First(&g, 1).Error
		if g.Status != "connected" {
			if g.Status == "expired" {
				return nil, errors.New("Gmail authorization expired. Reconnect Gmail in Settings.")
			}
			return nil, errors.New("Connect your Gmail account in Settings before syncing.")
		}
		var enabledCnt int64
		gdb.Model(&db.Sender{}).Where("enabled = 1").Count(&enabledCnt)
		if enabledCnt == 0 {
			return nil, errors.New("Add at least one enabled sender in Settings before syncing.")
		}
	} else if s.Timezone == nil || *s.Timezone == "" || s.Currency == nil || *s.Currency == "" {
		return nil, errors.New("Configure your country, timezone, and currency in Settings first.")
	}

	llmRuntime, err := domain.LoadLLMRuntime(gdb, "Select a model from your local LLM server in Settings before syncing.", r.llm)
	if err != nil {
		return nil, err
	}

	return &validatedConfig{
		CountryCode:    s.CountryCode,
		Timezone:       *s.Timezone,
		Currency:       *s.Currency,
		LlmProvider:    s.LlmProvider,
		LLM:            llmRuntime,
		SyncBatchLimit: s.SyncBatchLimit,
	}, nil
}

func TriggerSync(gdb *gorm.DB) (string, error) {
	return defaultRunner.TriggerSync(gdb)
}

func (r *Runner) TriggerSync(gdb *gorm.DB) (string, error) {
	return r.startSyncJob(gdb, false)
}

func RetryPendingAndFailedExtractions(gdb *gorm.DB) (string, error) {
	return defaultRunner.RetryPendingAndFailedExtractions(gdb)
}

func (r *Runner) RetryPendingAndFailedExtractions(gdb *gorm.DB) (string, error) {
	return r.startSyncJob(gdb, true)
}

func (r *Runner) startSyncJob(gdb *gorm.DB, retry bool) (string, error) {
	release, err := db.TryLockSync(gdb)
	if err != nil {
		return "", err
	}
	if release == nil {
		return "", errAlreadySyncing
	}
	started := false
	defer func() {
		if !started {
			release()
		}
	}()

	if err := r.assertNotSyncing(gdb); err != nil {
		return "", err
	}
	cfg, err := r.loadValidatedSettings(gdb, !retry)
	if err != nil {
		return "", err
	}

	runID := uuid.NewString()
	if err := gdb.Transaction(func(tx *gorm.DB) error {
		result := tx.Exec(`
			INSERT INTO sync_runs (id, status, phase, llm_provider, llm_model, started_at_utc)
			SELECT ?, 'running', 'preflight', ?, ?, ?
			WHERE NOT EXISTS (SELECT 1 FROM sync_runs WHERE status = 'running')`,
			runID, cfg.LlmProvider, cfg.LLM.Model, domain.NowUtcIsoSeconds())
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return errAlreadySyncing
		}
		if retry {
			return tx.Model(&db.RawEmail{}).Where("status = 'failed'").Updates(map[string]any{
				"status":        "pending",
				"error_message": nil,
			}).Error
		}
		return nil
	}); err != nil {
		return "", err
	}

	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	r.activeMu.Lock()
	r.active = &activeHandle{runID: runID, cancel: cancel, done: done}
	r.activeMu.Unlock()

	started = true
	go func() {
		defer func() {
			cancel()
			r.activeMu.Lock()
			if r.active != nil && r.active.runID == runID {
				r.active = nil
			}
			r.activeMu.Unlock()
			release()
			close(done)
		}()
		if retry {
			runRetryJob(ctx, gdb, runID, cfg)
		} else {
			r.runFullSyncJob(ctx, gdb, runID, cfg)
		}
	}()
	return runID, nil
}

func CancelSync(gdb *gorm.DB) bool {
	return defaultRunner.CancelSync(gdb)
}

func (r *Runner) CancelSync(gdb *gorm.DB) bool {
	h := r.getActive()
	if h != nil {
		h.cancel()
		select {
		case <-h.done:
		case <-time.After(10 * time.Second):
		}
		return true
	}
	release, err := db.TryLockSync(gdb)
	if err != nil || release == nil {
		return false
	}
	defer release()
	nowUtc := domain.NowUtcIsoSeconds()
	res := gdb.Exec(`
		UPDATE sync_runs
		SET status = 'cancelled', phase = 'done', finished_at_utc = COALESCE(finished_at_utc, ?)
		WHERE status = 'running'`, nowUtc)
	return res.RowsAffected > 0
}

func DismissPendingQueue(gdb *gorm.DB) (int64, error) {
	return defaultRunner.DismissPendingQueue(gdb)
}

func (r *Runner) DismissPendingQueue(gdb *gorm.DB) (int64, error) {
	release, err := db.TryLockSync(gdb)
	if err != nil {
		return 0, err
	}
	if release == nil {
		return 0, errAlreadySyncing
	}
	defer release()
	if err := r.assertNotSyncing(gdb); err != nil {
		return 0, err
	}
	res := gdb.Model(&db.RawEmail{}).
		Where("status IN ? AND NOT EXISTS (SELECT 1 FROM sync_runs WHERE status = 'running')", []string{"pending", "failed"}).
		Update("status", "dismissed")
	return res.RowsAffected, res.Error
}

func runRetryJob(runCtx context.Context, gdb *gorm.DB, runID string, cfg *validatedConfig) {
	if err := cfg.LLM.Preflight(runCtx); err != nil {
		finalizeWithError(gdb, runID, runCtx, err)
		return
	}
	if runCtx.Err() != nil {
		finalizeCancelled(gdb, runID)
		return
	}

	gdb.Exec(`UPDATE sync_runs SET phase = 'extracting' WHERE id = ? AND status = 'running'`, runID)

	closedDone := make(chan struct{})
	close(closedDone)
	runtimeErr := runExtractionWorker(runCtx, gdb, runID, cfg, nil, closedDone, nil)
	if runCtx.Err() != nil {
		finalizeCancelled(gdb, runID)
		return
	}
	if runtimeErr != nil {
		finalizeWithError(gdb, runID, runCtx, runtimeErr)
		return
	}
	finalizeCompleted(gdb, runID)
}

func (r *Runner) runFullSyncJob(runCtx context.Context, gdb *gorm.DB, runID string, cfg *validatedConfig) {
	if err := cfg.LLM.Preflight(runCtx); err != nil {
		finalizeWithError(gdb, runID, runCtx, err)
		return
	}
	if runCtx.Err() != nil {
		finalizeCancelled(gdb, runID)
		return
	}

	gdb.Exec(`UPDATE sync_runs SET phase = 'syncing' WHERE id = ? AND status = 'running'`, runID)

	fetchCtx, cancelFetch := context.WithCancel(runCtx)
	defer cancelFetch()

	notifyCh := make(chan struct{}, 1)
	fetchDoneCh := make(chan struct{})

	var (
		wg                sync.WaitGroup
		fetchErr          error
		extractRuntimeErr error
	)

	wg.Add(1)
	go func() {
		defer wg.Done()
		defer close(fetchDoneCh)
		fetchErr = r.runFetchWorker(fetchCtx, gdb, runID, cfg, notifyCh)
		if fetchCtx.Err() == nil && fetchErr == nil {
			gdb.Exec(`UPDATE sync_runs SET phase = 'extracting' WHERE id = ? AND status = 'running' AND phase = 'syncing'`, runID)
		}
	}()

	wg.Add(1)
	go func() {
		defer wg.Done()
		extractRuntimeErr = runExtractionWorker(runCtx, gdb, runID, cfg, notifyCh, fetchDoneCh, cancelFetch)
	}()

	wg.Wait()

	if runCtx.Err() != nil {
		finalizeCancelled(gdb, runID)
		return
	}
	if extractRuntimeErr != nil {
		finalizeWithError(gdb, runID, runCtx, extractRuntimeErr)
		return
	}
	if fetchErr != nil {
		finalizeWithError(gdb, runID, runCtx, fetchErr)
		return
	}
	finalizeCompleted(gdb, runID)
}

func (r *Runner) runFetchWorker(ctx context.Context, gdb *gorm.DB, runID string, cfg *validatedConfig, notifyCh chan<- struct{}) error {
	var senders []db.Sender
	if err := gdb.Where("enabled = 1").Order("email ASC").Find(&senders).Error; err != nil {
		return err
	}

	var knownRows []string
	if err := gdb.Model(&db.RawEmail{}).Pluck("gmail_message_id", &knownRows).Error; err != nil {
		return err
	}
	knownIDs := map[string]struct{}{}
	for _, id := range knownRows {
		knownIDs[id] = struct{}{}
	}

	const cursorOverlapMs int64 = 60_000
	remainingBudget := max(1, cfg.SyncBatchLimit)
	hasMoreEmails := false

	for _, sender := range senders {
		if ctx.Err() != nil {
			break
		}
		if remainingBudget <= 0 {
			hasMoreEmails = true
			break
		}

		backfillMs, err := domain.UtcIsoToEpochMs(sender.BackfillFromUtc)
		if err != nil {
			return err
		}
		overlapStartMs := max(0, backfillMs)
		if sender.LastInternalDateMs != nil {
			overlapStartMs = max(overlapStartMs, *sender.LastInternalDateMs-cursorOverlapMs)
		}
		afterEpochSec := overlapStartMs / 1000

		persister := newSenderMessagePersister(ctx, gdb, runID, sender.ID, knownIDs, notifyCh)
		fetchParams := gmail.FetchSenderMessagesParams{
			SenderEmail:     sender.Email,
			AfterEpochSec:   afterEpochSec,
			KnownMessageIDs: knownIDs,
			MaxMessages:     remainingBudget,
			OnMessage:       persister.Persist,
		}
		result, err := r.fetchSenderMessagesWithRetry(ctx, gdb, fetchParams, persister)
		if err != nil {
			return err
		}
		if result == nil {
			return nil
		}
		remainingBudget = max(0, remainingBudget-persister.FetchedCount())
		if result.HasMore {
			hasMoreEmails = true
		}
		if ctx.Err() != nil {
			break
		}

		if err := updateSenderSyncState(gdb, sender, result.HasMore); err != nil {
			return err
		}
	}

	if hasMoreEmails && ctx.Err() == nil {
		return gdb.Model(&db.SyncRun{}).Where("id = ? AND status = 'running'", runID).Update("has_more_emails", 1).Error
	}
	return nil
}

type senderMessagePersister struct {
	ctx      context.Context
	gdb      *gorm.DB
	runID    string
	senderID string
	notifyCh chan<- struct{}

	mu           sync.Mutex
	knownIDs     map[string]struct{}
	fetchedCount int
	err          error
}

func newSenderMessagePersister(
	ctx context.Context,
	gdb *gorm.DB,
	runID string,
	senderID string,
	knownIDs map[string]struct{},
	notifyCh chan<- struct{},
) *senderMessagePersister {
	return &senderMessagePersister{
		ctx:      ctx,
		gdb:      gdb,
		runID:    runID,
		senderID: senderID,
		notifyCh: notifyCh,
		knownIDs: knownIDs,
	}
}

func (p *senderMessagePersister) Persist(msg gmail.FetchedMessage) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.ctx.Err() != nil || p.err != nil {
		return
	}
	if _, ok := p.knownIDs[msg.GmailMessageID]; ok {
		return
	}
	insertedNew := false
	err := p.gdb.Transaction(func(tx *gorm.DB) error {
		res := tx.Exec(`
			INSERT INTO raw_emails (
				id, gmail_message_id, sender_id, from_address, subject, cleaned_text,
				internal_date_ms, received_at_utc, status
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')
			ON CONFLICT(gmail_message_id) DO NOTHING`,
			uuid.NewString(), msg.GmailMessageID, p.senderID, msg.FromAddress,
			msg.Subject, msg.CleanedText, msg.InternalDateMs, msg.ReceivedAtUtc,
		)
		if res.Error != nil {
			return res.Error
		}
		insertedNew = res.RowsAffected > 0
		if insertedNew {
			return tx.Exec(`UPDATE sync_runs SET fetched_count = fetched_count + 1, cleaned_count = cleaned_count + 1 WHERE id = ?`, p.runID).Error
		}
		return tx.Exec(`UPDATE sync_runs SET skipped_count = skipped_count + 1 WHERE id = ?`, p.runID).Error
	})
	if err != nil {
		p.err = fmt.Errorf("store Gmail message: %w", err)
		return
	}
	p.knownIDs[msg.GmailMessageID] = struct{}{}
	if insertedNew {
		p.fetchedCount++
		select {
		case p.notifyCh <- struct{}{}:
		default:
		}
	}
}

func (p *senderMessagePersister) Err() error {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.err
}

func (p *senderMessagePersister) FetchedCount() int {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.fetchedCount
}

func (r *Runner) fetchSenderMessagesWithRetry(
	ctx context.Context,
	gdb *gorm.DB,
	params gmail.FetchSenderMessagesParams,
	persister *senderMessagePersister,
) (*gmail.FetchSenderMessagesResult, error) {
	for attempt := 0; attempt < 2; attempt++ {
		forceRefresh := attempt > 0
		accessToken, err := r.gmail.GetValidAccessToken(ctx, gdb, forceRefresh)
		if err != nil {
			if ctx.Err() != nil {
				return nil, nil
			}
			return nil, err
		}

		params.AccessToken = accessToken
		result, err := r.gmail.FetchSenderMessages(ctx, params)
		if persistErr := persister.Err(); persistErr != nil {
			return nil, persistErr
		}
		if err == nil {
			return result, nil
		}
		if ctx.Err() != nil {
			return nil, nil
		}

		var unauth gmail.UnauthorizedError
		if !errors.As(err, &unauth) {
			return nil, err
		}
		if attempt == 0 {
			continue
		}
		if markErr := r.gmail.MarkAccessTokenExpired(gdb, accessToken); markErr != nil {
			return nil, markErr
		}
		return nil, &gmail.AuthExpiredError{Message: "Gmail authorization expired or was revoked. Reconnect Gmail in Settings."}
	}
	return nil, nil
}

func updateSenderSyncState(gdb *gorm.DB, sender db.Sender, hasMore bool) error {
	updates := map[string]any{
		"last_sync_at_utc": domain.NowUtcIsoSeconds(),
	}
	if !hasMore {
		var highWaterMark struct {
			MaxMs *int64
		}
		query := `
			SELECT MAX(internal_date_ms) AS max_ms
			FROM raw_emails
			WHERE sender_id = ? AND from_address = ? COLLATE NOCASE AND received_at_utc >= ?`
		args := []any{sender.ID, sender.Email, sender.BackfillFromUtc}
		if sender.LastInternalDateMs != nil {
			query += " AND internal_date_ms > ?"
			args = append(args, *sender.LastInternalDateMs)
		}
		if err := gdb.Raw(query, args...).Scan(&highWaterMark).Error; err != nil {
			return err
		}
		if highWaterMark.MaxMs != nil {
			updates["last_internal_date_ms"] = *highWaterMark.MaxMs
		}
	}
	return gdb.Model(&db.Sender{}).
		Where("id = ? AND email = ? AND backfill_from_utc = ? AND enabled = 1", sender.ID, sender.Email, sender.BackfillFromUtc).
		Updates(updates).Error
}

func nextPendingEmail(gdb *gorm.DB) (*domain.AdmissionEmail, bool) {
	var rows []domain.AdmissionEmail
	gdb.Raw(`
		SELECT re.id, re.sender_id, re.from_address, re.subject, re.cleaned_text, re.received_at_utc, s.role_hint
		FROM raw_emails re
		LEFT JOIN senders s ON s.id = re.sender_id
		WHERE re.status = 'pending'
		ORDER BY re.internal_date_ms ASC, re.rowid ASC
		LIMIT 1`).Scan(&rows)
	if len(rows) == 0 {
		return nil, false
	}
	return &rows[0], true
}

func runExtractionWorker(
	runCtx context.Context,
	gdb *gorm.DB,
	runID string,
	cfg *validatedConfig,
	notifyCh <-chan struct{},
	fetchDoneCh <-chan struct{},
	cancelFetch context.CancelFunc,
) error {
	prompt, _ := domain.LoadExtractionInput(gdb, cfg.CountryCode, &cfg.Currency, cfg.Timezone)

	fetchDone := false
	for {
		if runCtx.Err() != nil {
			return nil
		}

		email, found := nextPendingEmail(gdb)
		if !found {
			if fetchDone {
				return nil
			}
			select {
			case <-runCtx.Done():
				return nil
			case <-notifyCh:
			case <-fetchDoneCh:
				fetchDone = true
				fetchDoneCh = nil
			}
			continue
		}

		screened, err := domain.ScreenPendingEmail(gdb, *email, cfg.CountryCode, func(tx *gorm.DB) error {
			return tx.Exec(`UPDATE sync_runs SET skipped_count = skipped_count + 1 WHERE id = ?`, runID).Error
		})
		if err != nil {
			markEmailFailed(gdb, runID, email.ID, err.Error())
			continue
		}
		if !screened.NeedsLLM {
			continue
		}

		input := screened.Screened.ExtractionInput(gdb, prompt)
		extracted, err := cfg.LLM.ExtractTransaction(runCtx, input)
		if runCtx.Err() != nil {
			return nil
		}
		if err != nil {
			if llm.IsRuntimeError(err) {
				if cancelFetch != nil {
					cancelFetch()
				}
				return err
			}
			markEmailFailed(gdb, runID, email.ID, err.Error())
			continue
		}

		var admission domain.AdmissionResult
		txErr := db.RunImmediateTx(gdb, func(tx *gorm.DB) error {
			var admitErr error
			admission, admitErr = domain.AdmitLLMExtraction(tx, screened.Screened, *extracted, cfg.LLM.Model)
			if admitErr != nil {
				return admitErr
			}
			if !admission.Admitted() {
				return tx.Exec(`UPDATE sync_runs SET skipped_count = skipped_count + 1 WHERE id = ?`, runID).Error
			}
			provisionalCreated := 0
			if admission.CreatedProvisional != nil {
				provisionalCreated = 1
			}
			return tx.Exec(`
				UPDATE sync_runs
				SET imported_count = imported_count + 1,
				    provisional_accounts_created = provisional_accounts_created + ?
				WHERE id = ?`, provisionalCreated, runID).Error
		})
		if txErr != nil {
			markEmailFailed(gdb, runID, email.ID, txErr.Error())
			continue
		}
		if admission.CreatedProvisional != nil {
			createdProvisional := admission.CreatedProvisional
			idents := make([]string, 0, len(createdProvisional.Identifiers))
			for _, ident := range createdProvisional.Identifiers {
				idents = append(idents, ident.Value)
			}
			prompt.Accounts = append(prompt.Accounts, llm.AccountContext{
				ID:          createdProvisional.ID,
				Name:        createdProvisional.Name,
				Type:        createdProvisional.Type,
				Identifiers: idents,
			})
		}
	}
}

func markEmailFailed(gdb *gorm.DB, runID, emailID, errMsg string) {
	gdb.Model(&db.RawEmail{}).Where("id = ?", emailID).Updates(map[string]any{
		"status":        "failed",
		"error_message": errMsg,
	})
	gdb.Exec(`UPDATE sync_runs SET failed_count = failed_count + 1 WHERE id = ?`, runID)
}

func finalizeWithError(gdb *gorm.DB, runID string, ctx context.Context, err error) {
	if ctx.Err() != nil {
		finalizeCancelled(gdb, runID)
		return
	}
	gdb.Exec(`
		UPDATE sync_runs
		SET status = CASE WHEN imported_count > 0 OR merged_count > 0 THEN 'partial_error' ELSE 'failed' END,
		    phase = 'done',
		    error_message = ?,
		    finished_at_utc = ?
		WHERE id = ? AND status = 'running'`, err.Error(), domain.NowUtcIsoSeconds(), runID)
}

func finalizeCancelled(gdb *gorm.DB, runID string) {
	gdb.Exec(`
		UPDATE sync_runs
		SET status = 'cancelled', phase = 'done', finished_at_utc = COALESCE(finished_at_utc, ?)
		WHERE id = ? AND status = 'running'`, domain.NowUtcIsoSeconds(), runID)
}

func finalizeCompleted(gdb *gorm.DB, runID string) {
	gdb.Exec(`
		UPDATE sync_runs
		SET status = CASE WHEN failed_count > 0 THEN 'partial_error' ELSE 'completed' END,
		    phase = 'done',
		    finished_at_utc = ?
		WHERE id = ? AND status = 'running'`, domain.NowUtcIsoSeconds(), runID)
}
