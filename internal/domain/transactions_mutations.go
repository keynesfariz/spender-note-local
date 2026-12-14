package domain

import (
	"errors"
	"strings"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"cashnote/internal/db"
)

type CreateManualTransactionInput struct {
	Kind          string   `json:"kind"`
	AmountMinor   int64    `json:"amount_minor"`
	OccurredAtUtc string   `json:"occurred_at_utc"`
	Remark        string   `json:"remark"`
	Category      *string  `json:"category"`
	TagIDs        []string `json:"tag_ids"`
	AccountID     *string  `json:"account_id"`
	Note          *string  `json:"note"`
}

func validateTransactionCategoryID(tx *gorm.DB, rawCategory string) (string, error) {
	cat, err := lookupCategoryByName(tx, rawCategory)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return "", &ValidationError{Message: "Selected category does not exist."}
		}
		return "", err
	}
	return cat.ID, nil
}

func validateSelectedTagIDs(tx *gorm.DB, tagIDs []string) error {
	if len(tagIDs) == 0 {
		return nil
	}
	var existingCount int64
	if err := tx.Model(&db.Tag{}).Where("id IN ?", tagIDs).Count(&existingCount).Error; err != nil {
		return err
	}
	if int(existingCount) != len(tagIDs) {
		return &ValidationError{Message: "One or more selected tags do not exist."}
	}
	return nil
}

func validatePositiveAmount(amountMinor int64) error {
	if amountMinor <= 0 {
		return &ValidationError{Message: "Amount must be greater than zero."}
	}
	return nil
}

func validateOccurredAtUtc(raw string) (string, error) {
	occurred := strings.TrimSpace(raw)
	if !IsValidUtcIsoSeconds(occurred) {
		return "", &ValidationError{Message: "Transaction date must be a valid UTC ISO-8601 timestamp."}
	}
	return occurred, nil
}

func trimOptionalNote(raw *string) *string {
	if raw != nil && strings.TrimSpace(*raw) != "" {
		trimmed := strings.TrimSpace(*raw)
		return &trimmed
	}
	return nil
}

func resolveOptionalAccountID(tx *gorm.DB, raw *string, verifyExists bool) (*string, error) {
	if raw == nil {
		return nil, nil
	}
	accountID := strPtrOrNil(*raw)
	if accountID != nil && verifyExists {
		if err := AssertAccountExists(tx, *accountID, ""); err != nil {
			return nil, err
		}
	}
	return accountID, nil
}

func setTransactionTags(tx *gorm.DB, transactionID string, tagIDs []string, nowUtc string) error {
	if err := tx.Where("transaction_id = ?", transactionID).Delete(&db.TransactionTag{}).Error; err != nil {
		return err
	}
	if len(tagIDs) == 0 {
		return nil
	}
	rows := make([]db.TransactionTag, len(tagIDs))
	for i, tagID := range tagIDs {
		rows[i] = db.TransactionTag{
			TransactionID: transactionID,
			TagID:         tagID,
			CreatedAtUtc:  nowUtc,
		}
	}
	return tx.Create(&rows).Error
}

func replaceTransactionTags(tx *gorm.DB, transactionID string, rawTagIDs []string, nowUtc string) error {
	tagIDs := normalizeIDs(rawTagIDs)
	if err := validateSelectedTagIDs(tx, tagIDs); err != nil {
		return err
	}
	return setTransactionTags(tx, transactionID, tagIDs, nowUtc)
}

func resolveAndReplaceTransactionTags(tx *gorm.DB, transactionID string, rawTagIDs []string, rawTagNames []string, nowUtc string) error {
	callerTagIDs := normalizeIDs(rawTagIDs)

	pending := make([]struct {
		name string
		norm string
	}, 0, len(rawTagNames))
	norms := make([]string, 0, len(rawTagNames))
	seenLower := make(map[string]struct{}, len(rawTagNames))
	for _, rawName := range rawTagNames {
		name := strings.TrimSpace(rawName)
		if name == "" {
			continue
		}
		norm := strings.ToLower(name)
		if _, seen := seenLower[norm]; seen {
			continue
		}
		seenLower[norm] = struct{}{}
		pending = append(pending, struct {
			name string
			norm string
		}{name: name, norm: norm})
		norms = append(norms, norm)
	}

	allTagIDs := make([]string, 0, len(callerTagIDs)+len(pending))
	allTagIDs = append(allTagIDs, callerTagIDs...)

	if len(norms) > 0 {
		var existingTags []db.Tag
		if err := tx.Select("id, normalized_name").Where("normalized_name IN ?", norms).Find(&existingTags).Error; err != nil {
			return err
		}
		idByNorm := make(map[string]string, len(pending))
		for _, t := range existingTags {
			idByNorm[t.NormalizedName] = t.ID
		}

		newTags := make([]db.Tag, 0, len(pending))
		for _, item := range pending {
			if existingID, ok := idByNorm[item.norm]; ok {
				allTagIDs = append(allTagIDs, existingID)
				continue
			}
			createdID := uuid.NewString()
			idByNorm[item.norm] = createdID
			newTags = append(newTags, db.Tag{
				ID:             createdID,
				Name:           item.name,
				NormalizedName: item.norm,
				CreatedAtUtc:   nowUtc,
			})
			allTagIDs = append(allTagIDs, createdID)
		}
		if len(newTags) > 0 {
			if err := tx.Create(&newTags).Error; err != nil {
				return err
			}
		}
	}

	if err := validateSelectedTagIDs(tx, callerTagIDs); err != nil {
		return err
	}
	return setTransactionTags(tx, transactionID, normalizeIDs(allTagIDs), nowUtc)
}

func appendTransactionTagNames(tx *gorm.DB, transactionID string, names []string, nowUtc string) error {
	var currentIDs []string
	if err := tx.Model(&db.TransactionTag{}).Where("transaction_id = ?", transactionID).Pluck("tag_id", &currentIDs).Error; err != nil {
		return err
	}
	return resolveAndReplaceTransactionTags(tx, transactionID, currentIDs, names, nowUtc)
}

func copyTransactionTags(tx *gorm.DB, targetTxID string, sourceTxIDs []string, nowUtc string) error {
	if len(sourceTxIDs) == 0 {
		return nil
	}
	return tx.Exec(`
		INSERT OR IGNORE INTO transaction_tags (transaction_id, tag_id, created_at_utc)
		SELECT ?, tag_id, ? FROM transaction_tags WHERE transaction_id IN ?`,
		targetTxID, nowUtc, sourceTxIDs,
	).Error
}

func applyTransactionTags(tx *gorm.DB, txID string, hasTagIDs bool, tagIDs, tagNames, absorbedIDs []string, nowUtc string) error {
	if hasTagIDs {
		return resolveAndReplaceTransactionTags(tx, txID, tagIDs, tagNames, nowUtc)
	}
	if len(absorbedIDs) > 0 {
		if err := copyTransactionTags(tx, txID, absorbedIDs, nowUtc); err != nil {
			return err
		}
	}
	if len(tagNames) > 0 {
		return appendTransactionTagNames(tx, txID, tagNames, nowUtc)
	}
	return nil
}

func incomeReceivingCurrency(tx *gorm.DB, accountID *string, selected bool) (string, error) {
	if accountID == nil {
		return "", &ValidationError{Message: "Select a receiving account for income."}
	}
	var account db.Account
	err := tx.Select("currency").First(&account, "id = ?", *accountID).Error
	if selected && errors.Is(err, gorm.ErrRecordNotFound) {
		return "", &ValidationError{Message: "Selected account does not exist."}
	}
	return account.Currency, err
}

type validatedManualTransaction struct {
	kind     string
	occurred string
	remark   string
	category string
	note     *string
}

func validateManualTransactionInput(input CreateManualTransactionInput) (validatedManualTransaction, error) {
	kind := strings.TrimSpace(input.Kind)
	if kind == "" {
		kind = "expense"
	}
	if kind != "expense" && kind != "income" {
		return validatedManualTransaction{}, &ValidationError{Message: "Manual transactions must be an expense or income."}
	}
	if err := validatePositiveAmount(input.AmountMinor); err != nil {
		return validatedManualTransaction{}, err
	}
	occurred, err := validateOccurredAtUtc(input.OccurredAtUtc)
	if err != nil {
		return validatedManualTransaction{}, err
	}
	remark := strings.TrimSpace(input.Remark)
	if kind == "income" && remark == "" {
		remark = "Income"
	}
	if remark == "" {
		return validatedManualTransaction{}, &ValidationError{Message: "Remark is required."}
	}
	category := DefaultCategory
	if input.Category != nil && strings.TrimSpace(*input.Category) != "" {
		category = strings.TrimSpace(*input.Category)
	}
	return validatedManualTransaction{
		kind:     kind,
		occurred: occurred,
		remark:   remark,
		category: category,
		note:     trimOptionalNote(input.Note),
	}, nil
}

func CreateManualTransaction(gdb *gorm.DB, input CreateManualTransactionInput) (*TransactionListItem, error) {
	_, curPtr, err := getLocaleConfig(gdb)
	if err != nil {
		return nil, err
	}
	if curPtr == nil || *curPtr == "" {
		return nil, &ValidationError{Message: "Configure your country and currency in Settings before adding transactions."}
	}
	v, err := validateManualTransactionInput(input)
	if err != nil {
		return nil, err
	}

	var created TransactionListItem
	err = gdb.Transaction(func(tx *gorm.DB) error {
		categoryID, err := validateTransactionCategoryID(tx, v.category)
		if err != nil {
			return err
		}
		accountID, err := resolveOptionalAccountID(tx, input.AccountID, v.kind != "income")
		if err != nil {
			return err
		}

		currency := *curPtr
		if v.kind == "income" {
			currency, err = incomeReceivingCurrency(tx, accountID, true)
			if err != nil {
				return err
			}
		}
		id := uuid.NewString()
		nowUtc := NowUtcIsoSeconds()
		if err := tx.Create(&db.Transaction{
			ID:             id,
			SourceType:     "manual",
			Kind:           v.kind,
			AccountID:      accountID,
			AmountMinor:    input.AmountMinor,
			Currency:       currency,
			OccurredAtUtc:  v.occurred,
			Remark:         v.remark,
			CategoryID:     categoryID,
			ManualOverride: 0,
			Reviewed:       1,
			Note:           v.note,
			CreatedAtUtc:   nowUtc,
			UpdatedAtUtc:   nowUtc,
		}).Error; err != nil {
			return err
		}
		if err := replaceTransactionTags(tx, id, input.TagIDs, nowUtc); err != nil {
			return err
		}
		updated, err := getTransactionItem(tx, id, nil)
		if err != nil {
			return err
		}
		created = *updated
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &created, nil
}

type UpdateTransactionInput struct {
	Remark                 *string  `json:"remark"`
	RemarkUserEdited       *bool    `json:"remark_user_edited"`
	AmountMinor            *int64   `json:"amount_minor"`
	OccurredAtUtc          *string  `json:"occurred_at_utc"`
	Category               *string  `json:"category"`
	HasTagIDs              bool     `json:"-"`
	TagIDs                 []string `json:"tag_ids"`
	TagNames               []string `json:"tag_names"`
	HasAccountID           bool     `json:"-"`
	AccountID              *string  `json:"account_id"`
	HasNote                bool     `json:"-"`
	Note                   *string  `json:"note"`
	ConvertToLocalCurrency *bool    `json:"convertToLocalCurrency"`
}

func UpdateTransaction(gdb *gorm.DB, id string, patch UpdateTransactionInput) (*TransactionListItem, error) {
	var item TransactionListItem
	err := gdb.Transaction(func(tx *gorm.DB) error {
		_, appCurrency, err := getLocaleConfig(tx)
		if err != nil {
			return err
		}
		var current db.Transaction
		if err := tx.Where("id = ?", id).First(&current).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return &NotFoundError{Message: "Transaction not found."}
			}
			return err
		}

		if current.Kind == "transfer" {
			return &ConflictError{Message: "Open the transfer editor to change this transfer."}
		}
		amountMinor := current.AmountMinor
		if patch.AmountMinor != nil {
			amountMinor = *patch.AmountMinor
		}
		if err := validatePositiveAmount(amountMinor); err != nil {
			return err
		}

		occurred := current.OccurredAtUtc
		if patch.OccurredAtUtc != nil {
			occurred = *patch.OccurredAtUtc
		}
		occurred, err = validateOccurredAtUtc(occurred)
		if err != nil {
			return err
		}

		categoryID := current.CategoryID
		if patch.Category != nil {
			rawCat := strings.TrimSpace(*patch.Category)
			if rawCat == "" {
				return &ValidationError{Message: "Category is required."}
			}
			selectedID, err := validateTransactionCategoryID(tx, rawCat)
			if err != nil {
				return err
			}
			categoryID = selectedID
		}

		accountID := current.AccountID
		if patch.HasAccountID {
			accountID, err = resolveOptionalAccountID(tx, patch.AccountID, current.Kind != "income")
			if err != nil {
				return err
			}
		}

		note := current.Note
		if patch.HasNote {
			note = trimOptionalNote(patch.Note)
		}

		convertToLocal := patch.AmountMinor != nil
		if patch.ConvertToLocalCurrency != nil {
			convertToLocal = *patch.ConvertToLocalCurrency
		}
		nextCurrency := current.Currency
		if convertToLocal && appCurrency != nil && *appCurrency != "" {
			nextCurrency = *appCurrency
		}

		if current.Kind == "income" {
			receivingCurrency, err := incomeReceivingCurrency(tx, accountID, patch.HasAccountID)
			if err != nil {
				return err
			}
			if receivingCurrency != current.Currency && patch.AmountMinor == nil {
				return &ValidationError{Message: "Enter an amount in the receiving account's currency."}
			}
			nextCurrency = receivingCurrency
		}
		remark, remarkUserEdited, err := applyTransactionRemark(current, patch.Remark, patch.RemarkUserEdited)
		if err != nil {
			return err
		}
		manualOverride := current.ManualOverride
		if current.SourceType == "gmail" {
			manualOverride = 1
		}

		nowUtc := NowUtcIsoSeconds()
		if err := tx.Model(&db.Transaction{}).Where("id = ?", id).Updates(map[string]any{
			"account_id":         accountID,
			"amount_minor":       amountMinor,
			"currency":           nextCurrency,
			"occurred_at_utc":    occurred,
			"remark":             remark,
			"remark_user_edited": remarkUserEdited,
			"category_id":        categoryID,
			"manual_override":    manualOverride,
			"reviewed":           1,
			"note":               note,
			"updated_at_utc":     nowUtc,
		}).Error; err != nil {
			return err
		}

		if err := applyTransactionTags(tx, id, patch.HasTagIDs, patch.TagIDs, patch.TagNames, nil, nowUtc); err != nil {
			return err
		}

		updated, err := getTransactionItem(tx, id, nil)
		if err != nil {
			return err
		}
		item = *updated
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &item, nil
}

func normalizeIDs(rawIDs []string) []string {
	seen := make(map[string]struct{}, len(rawIDs))
	ids := make([]string, 0, len(rawIDs))
	for _, raw := range rawIDs {
		id := strings.TrimSpace(raw)
		if id == "" {
			continue
		}
		if _, ok := seen[id]; !ok {
			seen[id] = struct{}{}
			ids = append(ids, id)
		}
	}
	return ids
}

func dismissEmailsAndDeleteTransactions(tx *gorm.DB, ids []string) (int64, error) {
	emailSubquery := tx.Model(&db.TransactionSource{}).Select("email_id").Where("transaction_id IN ?", ids)
	if err := tx.Model(&db.RawEmail{}).Where("id IN (?)", emailSubquery).Update("status", "dismissed").Error; err != nil {
		return 0, err
	}
	res := tx.Where("id IN ?", ids).Delete(&db.Transaction{})
	if res.Error != nil {
		return 0, res.Error
	}
	return res.RowsAffected, nil
}

func DeleteTransaction(gdb *gorm.DB, id string) error {
	return gdb.Transaction(func(tx *gorm.DB) error {
		deleted, err := dismissEmailsAndDeleteTransactions(tx, []string{id})
		if err != nil {
			return err
		}
		if deleted == 0 {
			return &NotFoundError{Message: "Transaction not found."}
		}
		return nil
	})
}

func DeleteTransactions(gdb *gorm.DB, transactionIDs []string) (int64, error) {
	ids := normalizeIDs(transactionIDs)
	if len(ids) == 0 {
		return 0, &ValidationError{Message: "Select at least one transaction to delete."}
	}

	var deletedCount int64
	err := gdb.Transaction(func(tx *gorm.DB) error {
		deleted, err := dismissEmailsAndDeleteTransactions(tx, ids)
		if err != nil {
			return err
		}
		if int(deleted) != len(ids) {
			return &NotFoundError{Message: "Cannot delete: one or more selected transactions no longer exist."}
		}
		deletedCount = deleted
		return nil
	})
	if err != nil {
		return 0, err
	}
	return deletedCount, nil
}

func nullableStringEqual(a, b *string) bool {
	if a == nil && b == nil {
		return true
	}
	if a == nil || b == nil {
		return false
	}
	return *a == *b
}

func MarkTransactionsReviewed(gdb *gorm.DB, transactionIDs []string) (int64, error) {
	ids := normalizeIDs(transactionIDs)
	if len(ids) == 0 {
		return 0, &ValidationError{Message: "Select at least one transaction to mark reviewed."}
	}

	res := gdb.Model(&db.Transaction{}).Where("id IN ?", ids).Updates(map[string]any{
		"reviewed":       1,
		"updated_at_utc": NowUtcIsoSeconds(),
	})
	if res.Error != nil {
		return 0, res.Error
	}
	return res.RowsAffected, nil
}

type BulkUpdateTransactionsInput struct {
	TransactionIDs []string `json:"transactionIds"`
	HasAccountID   bool     `json:"-"`
	AccountID      *string  `json:"account_id"`
	HasCategory    bool     `json:"-"`
	Category       *string  `json:"category"`
	HasTagIDs      bool     `json:"-"`
	TagIDs         []string `json:"tag_ids"`
	MarkReviewed   bool     `json:"markReviewed"`
}

type BulkUpdateTransactionsResult struct {
	UpdatedCount               int64                       `json:"updatedCount"`
	EmptiedProvisionalAccounts []EmptiedProvisionalAccount `json:"emptiedProvisionalAccounts"`
}

func validateBulkAccountForIncome(rows []db.Transaction, accountID *string, accountCurrency string) error {
	for _, row := range rows {
		if row.Kind != "income" {
			continue
		}
		if accountID == nil {
			return &ValidationError{Message: "Select a receiving account for income."}
		}
		if accountCurrency != row.Currency {
			return &ValidationError{Message: "Selected account currency must match the income transaction currency."}
		}
	}
	return nil
}

func hasIncomeRow(rows []db.Transaction) bool {
	for _, row := range rows {
		if row.Kind == "income" {
			return true
		}
	}
	return false
}

func fetchAccountCurrency(tx *gorm.DB, accountID string) (string, error) {
	var account db.Account
	if err := tx.Select("currency").Where("id = ?", accountID).First(&account).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return "", &ValidationError{Message: "Selected account does not exist."}
		}
		return "", err
	}
	return account.Currency, nil
}

func bulkAccountCurrency(tx *gorm.DB, ordered []db.Transaction, resolvedAccountID *string) (string, error) {
	if resolvedAccountID == nil {
		return "", nil
	}
	if !hasIncomeRow(ordered) {
		if err := AssertAccountExists(tx, *resolvedAccountID, ""); err != nil {
			return "", err
		}
		return "", nil
	}
	return fetchAccountCurrency(tx, *resolvedAccountID)
}

func BulkUpdateTransactions(gdb *gorm.DB, input BulkUpdateTransactionsInput) (*BulkUpdateTransactionsResult, error) {
	ids := normalizeIDs(input.TransactionIDs)
	if len(ids) == 0 {
		return nil, &ValidationError{Message: "Select at least one transaction to update."}
	}
	if !input.HasAccountID && !input.HasCategory && !input.HasTagIDs && !input.MarkReviewed {
		return nil, &ValidationError{Message: "Select at least one change to apply."}
	}
	// Cap after dedupe: a raw list longer than 100 that collapses to at most
	// 100 distinct IDs still passes because the effective batch is bounded.
	if len(ids) > 100 {
		return nil, &ValidationError{Message: "Select at most 100 transactions to update."}
	}

	var result BulkUpdateTransactionsResult
	err := db.RunImmediateTx(gdb, func(tx *gorm.DB) error {
		var rows []db.Transaction
		if err := tx.Where("id IN ?", ids).Find(&rows).Error; err != nil {
			return err
		}
		if len(rows) != len(ids) {
			return &NotFoundError{Message: "Cannot update: one or more selected transactions no longer exist."}
		}
		rowsByID := make(map[string]db.Transaction, len(rows))
		for _, row := range rows {
			if row.Kind == "transfer" {
				return &ConflictError{Message: "Bulk edit is unavailable when a transfer is selected."}
			}
			rowsByID[row.ID] = row
		}
		ordered := make([]db.Transaction, 0, len(ids))
		for _, id := range ids {
			ordered = append(ordered, rowsByID[id])
		}

		var categoryID string
		if input.HasCategory {
			if input.Category == nil || strings.TrimSpace(*input.Category) == "" {
				return &ValidationError{Message: "Category is required."}
			}
			selectedID, err := validateTransactionCategoryID(tx, strings.TrimSpace(*input.Category))
			if err != nil {
				return err
			}
			categoryID = selectedID
		}

		var resolvedAccountID *string
		if input.HasAccountID {
			resolved, err := resolveOptionalAccountID(tx, input.AccountID, false)
			if err != nil {
				return err
			}
			resolvedAccountID = resolved
			accountCurrency, err := bulkAccountCurrency(tx, ordered, resolvedAccountID)
			if err != nil {
				return err
			}
			if err := validateBulkAccountForIncome(ordered, resolvedAccountID, accountCurrency); err != nil {
				return err
			}
		}

		tagIDs := normalizeIDs(input.TagIDs)
		if input.HasTagIDs {
			if err := validateSelectedTagIDs(tx, tagIDs); err != nil {
				return err
			}
		}

		priorAccountIDs := []string{}
		if input.HasAccountID {
			for _, row := range ordered {
				if row.AccountID != nil && !nullableStringEqual(row.AccountID, resolvedAccountID) {
					priorAccountIDs = append(priorAccountIDs, *row.AccountID)
				}
			}
		}

		dataChanged := input.HasAccountID || input.HasCategory || input.HasTagIDs
		nowUtc := NowUtcIsoSeconds()
		updates := map[string]any{"updated_at_utc": nowUtc}
		if input.HasAccountID {
			updates["account_id"] = resolvedAccountID
		}
		if input.HasCategory {
			updates["category_id"] = categoryID
		}
		if input.MarkReviewed {
			updates["reviewed"] = 1
		}
		if err := tx.Model(&db.Transaction{}).Where("id IN ?", ids).Updates(updates).Error; err != nil {
			return err
		}
		if dataChanged {
			if err := tx.Model(&db.Transaction{}).
				Where("id IN ? AND source_type = 'gmail'", ids).
				Update("manual_override", 1).Error; err != nil {
				return err
			}
		}
		if input.HasTagIDs {
			if err := tx.Where("transaction_id IN ?", ids).Delete(&db.TransactionTag{}).Error; err != nil {
				return err
			}
			if len(tagIDs) > 0 {
				rows := make([]db.TransactionTag, 0, len(ids)*len(tagIDs))
				for _, id := range ids {
					for _, tagID := range tagIDs {
						rows = append(rows, db.TransactionTag{
							TransactionID: id,
							TagID:         tagID,
							CreatedAtUtc:  nowUtc,
						})
					}
				}
				if err := tx.CreateInBatches(&rows, 100).Error; err != nil {
					return err
				}
			}
		}

		emptied, err := findEmptiedProvisionalAccounts(tx, priorAccountIDs)
		if err != nil {
			return err
		}
		result = BulkUpdateTransactionsResult{
			UpdatedCount:               int64(len(ordered)),
			EmptiedProvisionalAccounts: emptied,
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &result, nil
}

type DuplicateMergeInput struct {
	KeepTransactionID string  `json:"keepTransactionId"`
	DropTransactionID string  `json:"dropTransactionId"`
	HasAccountID      bool    `json:"-"`
	AccountID         *string `json:"account_id"`
}

type MergeTransactionResult struct {
	TransactionListItem
	EmptiedProvisionalAccounts []EmptiedProvisionalAccount `json:"emptiedProvisionalAccounts"`
}

func DuplicateMergeTransactions(gdb *gorm.DB, input DuplicateMergeInput) (*MergeTransactionResult, error) {
	keepID := strings.TrimSpace(input.KeepTransactionID)
	dropID := strings.TrimSpace(input.DropTransactionID)
	if keepID == "" || dropID == "" || keepID == dropID {
		return nil, &ValidationError{Message: "Duplicate merge requires exactly 2 distinct transactions."}
	}

	var result MergeTransactionResult
	err := db.RunImmediateTx(gdb, func(tx *gorm.DB) error {
		var keepTx, dropTx db.Transaction
		if err := tx.Where("id = ?", keepID).First(&keepTx).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return &NotFoundError{Message: "Cannot merge: one or both transactions no longer exist."}
			}
			return err
		}
		if err := tx.Where("id = ?", dropID).First(&dropTx).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return &NotFoundError{Message: "Cannot merge: one or both transactions no longer exist."}
			}
			return err
		}
		if keepTx.Kind != "expense" || dropTx.Kind != "expense" {
			return &ConflictError{Message: "Only expenses can be merged as duplicates."}
		}
		if keepTx.Currency != dropTx.Currency {
			return &ConflictError{Message: "Duplicate merge requires transactions with the same currency."}
		}
		if keepTx.AmountMinor != dropTx.AmountMinor {
			return &ConflictError{Message: "Duplicate merge requires transactions with equal amounts."}
		}

		priorAccountIDs := []string{}
		if keepTx.AccountID != nil {
			priorAccountIDs = append(priorAccountIDs, *keepTx.AccountID)
		}
		if dropTx.AccountID != nil {
			priorAccountIDs = append(priorAccountIDs, *dropTx.AccountID)
		}

		finalAccountID := keepTx.AccountID
		accountChanged := false
		if input.HasAccountID {
			resolvedAccountID, err := resolveOptionalAccountID(tx, input.AccountID, true)
			if err != nil {
				return err
			}
			finalAccountID = resolvedAccountID
			accountChanged = !nullableStringEqual(finalAccountID, keepTx.AccountID)
		}

		if err := tx.Model(&db.TransactionSource{}).Where("transaction_id = ?", dropID).Updates(map[string]any{
			"transaction_id": keepID,
			"match_state":    "confirmed",
		}).Error; err != nil {
			return err
		}
		if err := tx.Model(&db.TransactionSource{}).Where("transaction_id = ?", keepID).Update("match_state", "confirmed").Error; err != nil {
			return err
		}

		nowUtc := NowUtcIsoSeconds()
		if err := copyTransactionTags(tx, keepID, []string{dropID}, nowUtc); err != nil {
			return err
		}

		if err := tx.Where("id = ?", dropID).Delete(&db.Transaction{}).Error; err != nil {
			return err
		}

		updates := map[string]any{
			"account_id":              finalAccountID,
			"ambiguous_source_amount": keepTx.AmbiguousSourceAmount || dropTx.AmbiguousSourceAmount,
			"reviewed":                1,
			"updated_at_utc":          nowUtc,
		}
		if keepTx.SourceType == "gmail" && (accountChanged || !nullableStringEqual(keepTx.AccountID, dropTx.AccountID)) {
			updates["manual_override"] = 1
		}
		if err := tx.Model(&db.Transaction{}).Where("id = ?", keepID).Updates(updates).Error; err != nil {
			return err
		}

		emptied, err := findEmptiedProvisionalAccounts(tx, priorAccountIDs)
		if err != nil {
			return err
		}

		updated, err := getTransactionItem(tx, keepID, nil)
		if err != nil {
			return err
		}
		result = MergeTransactionResult{TransactionListItem: *updated, EmptiedProvisionalAccounts: emptied}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &result, nil
}

type CombineTransactionsInput struct {
	Remark           string   `json:"remark"`
	RemarkUserEdited *bool    `json:"remark_user_edited"`
	TransactionIDs   []string `json:"transactionIds"`
	Category         *string  `json:"category"`
	HasTagIDs        bool     `json:"-"`
	TagIDs           []string `json:"tag_ids"`
	TagNames         []string `json:"tag_names"`
	HasAccountID     bool     `json:"-"`
	AccountID        *string  `json:"account_id"`
	OccurredAtUtc    string   `json:"occurred_at_utc"`
	HasNote          bool     `json:"-"`
	Note             *string  `json:"note"`
}

func applyTransactionRemark(current db.Transaction, input *string, userEdited *bool) (string, bool, error) {
	if input == nil {
		return current.Remark, current.RemarkUserEdited, nil
	}
	remark := strings.TrimSpace(*input)
	if remark == "" {
		if current.Kind == "income" {
			return "Income", false, nil
		}
		return "", false, &ValidationError{Message: "Remark is required."}
	}
	if userEdited != nil && !*userEdited {
		return remark, false, nil
	}
	if remark == current.Remark {
		return current.Remark, current.RemarkUserEdited, nil
	}
	return remark, userEdited == nil || *userEdited, nil
}

func loadValidatedCombineSources(tx *gorm.DB, ids []string) (db.Transaction, int64, []string, error) {
	var rows []db.Transaction
	if err := tx.Where("id IN ?", ids).Find(&rows).Error; err != nil {
		return db.Transaction{}, 0, nil, err
	}
	for _, row := range rows {
		if row.Kind != "expense" {
			return db.Transaction{}, 0, nil, &ConflictError{Message: "Only expenses can be combined."}
		}
	}
	if len(rows) != len(ids) {
		return db.Transaction{}, 0, nil, &NotFoundError{Message: "Cannot combine: one or more selected transactions no longer exist."}
	}

	survivorID := ids[0]
	baseCurrency := rows[0].Currency
	var survivor db.Transaction
	var totalAmount int64
	priorAccountIDs := []string{}
	for _, row := range rows {
		if row.Currency != baseCurrency {
			return db.Transaction{}, 0, nil, &ConflictError{Message: "Combine transactions requires all selected transactions to share the same currency."}
		}
		if row.AccountID != nil {
			priorAccountIDs = append(priorAccountIDs, *row.AccountID)
		}
		if row.ID == survivorID {
			survivor = row
		}
		totalAmount += row.AmountMinor
	}
	return survivor, totalAmount, priorAccountIDs, nil
}

func CombineTransactions(gdb *gorm.DB, input CombineTransactionsInput) (*MergeTransactionResult, error) {
	ids := normalizeIDs(input.TransactionIDs)
	if len(ids) < 2 {
		return nil, &ValidationError{Message: "Combine transactions requires at least 2 distinct transactions."}
	}

	remarkInput := strings.TrimSpace(input.Remark)
	if remarkInput == "" {
		return nil, &ValidationError{Message: "Remark is required."}
	}
	occurred, err := validateOccurredAtUtc(input.OccurredAtUtc)
	if err != nil {
		return nil, err
	}
	category := DefaultCategory
	if input.Category != nil && strings.TrimSpace(*input.Category) != "" {
		category = strings.TrimSpace(*input.Category)
	}

	var result MergeTransactionResult
	err = db.RunImmediateTx(gdb, func(tx *gorm.DB) error {
		survivor, totalAmount, priorAccountIDs, err := loadValidatedCombineSources(tx, ids)
		if err != nil {
			return err
		}

		remark, remarkUserEdited, err := applyTransactionRemark(survivor, &remarkInput, input.RemarkUserEdited)
		if err != nil {
			return err
		}

		accountID := survivor.AccountID
		if input.HasAccountID {
			accountID, err = resolveOptionalAccountID(tx, input.AccountID, true)
			if err != nil {
				return err
			}
		}

		var note *string
		if input.HasNote {
			note = trimOptionalNote(input.Note)
		}

		categoryID, err := validateTransactionCategoryID(tx, category)
		if err != nil {
			return err
		}

		survivorID := ids[0]
		absorbedIDs := ids[1:]
		nowUtc := NowUtcIsoSeconds()

		if err := applyTransactionTags(tx, survivorID, input.HasTagIDs, input.TagIDs, input.TagNames, absorbedIDs, nowUtc); err != nil {
			return err
		}

		if err := tx.Model(&db.TransactionSource{}).Where("transaction_id IN ?", absorbedIDs).Updates(map[string]any{
			"transaction_id": survivorID,
			"match_state":    "confirmed",
		}).Error; err != nil {
			return err
		}
		if err := tx.Model(&db.TransactionSource{}).Where("transaction_id = ?", survivorID).Update("match_state", "confirmed").Error; err != nil {
			return err
		}

		if err := tx.Where("id IN ?", absorbedIDs).Delete(&db.Transaction{}).Error; err != nil {
			return err
		}

		if err := tx.Model(&db.Transaction{}).Where("id = ?", survivorID).Updates(map[string]any{
			"account_id":              accountID,
			"amount_minor":            totalAmount,
			"occurred_at_utc":         occurred,
			"remark":                  remark,
			"remark_user_edited":      remarkUserEdited,
			"category_id":             categoryID,
			"manual_override":         1,
			"ambiguous_source_amount": true,
			"reviewed":                1,
			"note":                    note,
			"updated_at_utc":          nowUtc,
		}).Error; err != nil {
			return err
		}

		emptied, err := findEmptiedProvisionalAccounts(tx, priorAccountIDs)
		if err != nil {
			return err
		}

		updated, err := getTransactionItem(tx, survivorID, nil)
		if err != nil {
			return err
		}
		result = MergeTransactionResult{TransactionListItem: *updated, EmptiedProvisionalAccounts: emptied}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &result, nil
}
