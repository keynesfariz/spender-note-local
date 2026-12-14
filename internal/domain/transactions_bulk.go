package domain

import (
	"strings"

	"gorm.io/gorm"

	"cashnote/internal/db"
)

type BulkUpdateTransactionsInput struct {
	TransactionIDs    []string          `json:"transactionIds"`
	HasAccountID      bool              `json:"-"`
	AccountID         *string           `json:"account_id"`
	HasCategory       bool              `json:"-"`
	Category          *string           `json:"category"`
	HasTagIDs         bool              `json:"-"`
	TagIDs            []string          `json:"tag_ids"`
	MarkReviewed      bool              `json:"markReviewed"`
	ExpectedUpdatedAt map[string]string `json:"expectedUpdatedAt"`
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
	return incomeReceivingCurrency(tx, resolvedAccountID, true)
}

func BulkUpdateTransactions(gdb *gorm.DB, input BulkUpdateTransactionsInput) (*BulkUpdateTransactionsResult, error) {
	ids := normalizeIDs(input.TransactionIDs)
	if len(ids) == 0 {
		return nil, &ValidationError{Message: "Select at least one transaction to update."}
	}
	if !input.HasAccountID && !input.HasCategory && !input.HasTagIDs && !input.MarkReviewed {
		return nil, &ValidationError{Message: "Select at least one change to apply."}
	}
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
		if err := verifyExpectedUpdatedAt(ordered, input.ExpectedUpdatedAt); err != nil {
			return err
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
			priorAccountIDs = collectPriorAccountIDs(ordered, resolvedAccountID)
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
