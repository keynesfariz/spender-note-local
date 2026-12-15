package domain

import (
	"errors"
	"slices"
	"strings"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"cashnote/internal/db"
	"cashnote/internal/llm"
)

type CategorySummary struct {
	ID               string `gorm:"column:id" json:"id"`
	Name             string `gorm:"column:name" json:"name"`
	Icon             string `gorm:"column:icon" json:"icon"`
	IsSystem         int    `gorm:"column:is_system" json:"is_system"`
	SortOrder        int    `gorm:"column:sort_order" json:"sort_order"`
	TransactionCount int64  `gorm:"column:transaction_count" json:"transaction_count"`
	CreatedAtUtc     string `gorm:"column:created_at_utc" json:"created_at_utc"`
}

type CreateCategoryInput struct {
	Name string `json:"name"`
	Icon string `json:"icon"`
}

type UpdateCategoryInput struct {
	Name *string `json:"name"`
	Icon *string `json:"icon"`
}

func ListCategories(gdb *gorm.DB) ([]CategorySummary, error) {
	rows := []CategorySummary{}
	if err := gdb.Raw(`
		SELECT
			c.id,
			c.name,
			c.icon,
			c.is_system,
			c.sort_order,
			c.created_at_utc,
			COUNT(t.id) AS transaction_count
		FROM categories c
		LEFT JOIN transactions t ON t.category_id = c.id
		GROUP BY c.id
		ORDER BY c.is_system ASC, c.sort_order ASC, LOWER(c.name) ASC`,
	).Scan(&rows).Error; err != nil {
		return nil, err
	}
	return rows, nil
}

func ListCategoryNames(gdb *gorm.DB) ([]string, error) {
	var names []string
	if err := gdb.Raw(`
		SELECT name
		FROM categories
		ORDER BY is_system ASC, sort_order ASC, LOWER(name) ASC`,
	).Scan(&names).Error; err != nil {
		return nil, err
	}
	return llm.ResolveCategories(names), nil
}

func reassignExtractionCategory(tx *gorm.DB, fromNames []string, toName string) error {
	return tx.Model(&db.EmailExtraction{}).
		Where("category IN ?", fromNames).
		Update("category", toName).Error
}

func lookupCategoryByName(gdb *gorm.DB, raw string) (*db.Category, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil, gorm.ErrRecordNotFound
	}
	var cat db.Category
	if err := gdb.Where("normalized_name = ?", strings.ToLower(trimmed)).First(&cat).Error; err != nil {
		return nil, err
	}
	return &cat, nil
}

func ResolveKnownCategory(gdb *gorm.DB, raw string) string {
	cat, err := lookupCategoryByName(gdb, raw)
	if err == nil && cat != nil {
		return cat.Name
	}
	return DefaultCategory
}

func resolveTransactionCategory(tx *gorm.DB, name string) (*db.Category, error) {
	cat, err := lookupCategoryByName(tx, name)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return lookupCategoryByName(tx, DefaultCategory)
	}
	return cat, err
}

func getCategorySummaryByID(gdb *gorm.DB, id string) (*CategorySummary, error) {
	var rows []CategorySummary
	if err := gdb.Raw(`
		SELECT
			c.id,
			c.name,
			c.icon,
			c.is_system,
			c.sort_order,
			c.created_at_utc,
			COUNT(t.id) AS transaction_count
		FROM categories c
		LEFT JOIN transactions t ON t.category_id = c.id
		WHERE c.id = ?
		GROUP BY c.id`,
		id,
	).Scan(&rows).Error; err != nil {
		return nil, err
	}
	if len(rows) == 0 {
		return nil, errors.New("Category not found.")
	}
	return &rows[0], nil
}

func CreateCategory(gdb *gorm.DB, input CreateCategoryInput) (*CategorySummary, error) {
	name := strings.TrimSpace(input.Name)
	if name == "" {
		return nil, errors.New("Category name is required.")
	}
	icon := strings.TrimSpace(input.Icon)
	if icon == "" {
		icon = "Tag"
	}
	norm := strings.ToLower(name)

	var createdID string
	err := gdb.Transaction(func(tx *gorm.DB) error {
		var dupCount int64
		if err := tx.Model(&db.Category{}).Where("normalized_name = ?", norm).Count(&dupCount).Error; err != nil {
			return err
		}
		if dupCount > 0 {
			return errors.New("A category with this name already exists.")
		}

		var maxOrder int
		if err := tx.Raw(`SELECT COALESCE(MAX(sort_order), 0) FROM categories WHERE is_system = 0`).Scan(&maxOrder).Error; err != nil {
			return err
		}

		createdID = uuid.NewString()
		return tx.Create(&db.Category{
			ID:             createdID,
			Name:           name,
			NormalizedName: norm,
			Icon:           icon,
			IsSystem:       0,
			SortOrder:      maxOrder + 1,
			CreatedAtUtc:   NowUtcIsoSeconds(),
		}).Error
	})
	if err != nil {
		return nil, err
	}
	return getCategorySummaryByID(gdb, createdID)
}

func UpdateCategory(gdb *gorm.DB, id string, input UpdateCategoryInput) (*CategorySummary, error) {
	id = strings.TrimSpace(id)
	if id == "" {
		return nil, errors.New("Category ID is required.")
	}

	var updated *CategorySummary
	err := gdb.Transaction(func(tx *gorm.DB) error {
		var current db.Category
		if err := tx.Where("id = ?", id).First(&current).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return errors.New("Category not found.")
			}
			return err
		}
		if current.IsSystem == 1 {
			return errors.New("The default 'Other' category is read-only and cannot be modified.")
		}

		nextName := current.Name
		if input.Name != nil {
			nextName = strings.TrimSpace(*input.Name)
		}
		if nextName == "" {
			return errors.New("Category name is required.")
		}
		nextNorm := strings.ToLower(nextName)

		nextIcon := current.Icon
		if input.Icon != nil {
			nextIcon = strings.TrimSpace(*input.Icon)
		}
		if nextIcon == "" {
			return errors.New("Category icon is required.")
		}

		if nextNorm != current.NormalizedName {
			var dupCount int64
			if err := tx.Model(&db.Category{}).
				Where("normalized_name = ? AND id <> ?", nextNorm, id).
				Count(&dupCount).Error; err != nil {
				return err
			}
			if dupCount > 0 {
				return errors.New("A category with this name already exists.")
			}
		}

		if nextName != current.Name {
			if err := reassignExtractionCategory(tx, []string{current.Name}, nextName); err != nil {
				return err
			}
		}

		if err := tx.Model(&db.Category{}).Where("id = ?", id).Updates(map[string]any{
			"name":            nextName,
			"normalized_name": nextNorm,
			"icon":            nextIcon,
		}).Error; err != nil {
			return err
		}

		summary, err := getCategorySummaryByID(tx, id)
		if err != nil {
			return err
		}
		updated = summary
		return nil
	})
	if err != nil {
		return nil, err
	}
	return updated, nil
}

const bulkCategoryNotFoundMessage = "Cannot delete: one or more selected categories no longer exist."

func replacementCategoryName(raw string) string {
	targetName := strings.TrimSpace(raw)
	if targetName == "" {
		return DefaultCategory
	}
	return targetName
}

func reassignTransactionsToCategory(tx *gorm.DB, ids []string, replacement *db.Category) error {
	return tx.Model(&db.Transaction{}).
		Where("category_id IN ?", ids).
		Updates(map[string]any{
			"category_id":    replacement.ID,
			"updated_at_utc": NowUtcIsoSeconds(),
		}).Error
}

func DeleteCategory(gdb *gorm.DB, id string, replaceWithCategory string) error {
	id = strings.TrimSpace(id)
	if id == "" {
		return errors.New("Category ID is required.")
	}

	return gdb.Transaction(func(tx *gorm.DB) error {
		var current db.Category
		if err := tx.Where("id = ?", id).First(&current).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return errors.New("Category not found.")
			}
			return err
		}
		if current.IsSystem == 1 {
			return errors.New("The default 'Other' category cannot be deleted.")
		}

		replacement, err := lookupCategoryByName(tx, replacementCategoryName(replaceWithCategory))
		if err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return errors.New("Replacement category does not exist.")
			}
			return err
		}
		if replacement.ID == current.ID {
			return errors.New("Replacement category must be a different existing category.")
		}

		if err := reassignTransactionsToCategory(tx, []string{current.ID}, replacement); err != nil {
			return err
		}
		if err := reassignExtractionCategory(tx, []string{current.Name}, replacement.Name); err != nil {
			return err
		}

		return tx.Where("id = ?", id).Delete(&db.Category{}).Error
	})
}

func loadBulkCategoryTargets(tx *gorm.DB, ids []string) ([]db.Category, error) {
	var targets []db.Category
	if err := tx.Select("id", "name", "is_system").Where("id IN ?", ids).Find(&targets).Error; err != nil {
		return nil, err
	}
	if len(targets) != len(ids) {
		return nil, &NotFoundError{Message: bulkCategoryNotFoundMessage}
	}
	return targets, nil
}

func targetCategoryNames(targets []db.Category) []string {
	names := make([]string, 0, len(targets))
	for _, target := range targets {
		names = append(names, target.Name)
	}
	return names
}

func resolveBulkReplacement(tx *gorm.DB, raw string, ids []string) (*db.Category, error) {
	replacement, err := lookupCategoryByName(tx, replacementCategoryName(raw))
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, &ValidationError{Message: "Replacement category does not exist."}
		}
		return nil, err
	}
	if slices.Contains(ids, replacement.ID) {
		return nil, &ValidationError{Message: "Replacement category must not be one of the categories being deleted."}
	}
	return replacement, nil
}

func reassignBulkCategoryTransactions(tx *gorm.DB, ids []string, targets []db.Category, replacement *db.Category) error {
	if err := reassignTransactionsToCategory(tx, ids, replacement); err != nil {
		return err
	}
	return reassignExtractionCategory(tx, targetCategoryNames(targets), replacement.Name)
}

func DeleteCategories(gdb *gorm.DB, rawIDs []string, replaceWithCategory string) (int64, error) {
	ids := normalizeIDs(rawIDs)
	if len(ids) == 0 {
		return 0, &ValidationError{Message: "Select at least one category to delete."}
	}

	var deletedCount int64
	err := db.RunImmediateTx(gdb, func(tx *gorm.DB) error {
		targets, err := loadBulkCategoryTargets(tx, ids)
		if err != nil {
			return err
		}
		for _, target := range targets {
			if target.IsSystem == 1 {
				return &ValidationError{Message: "The default 'Other' category cannot be deleted."}
			}
		}
		replacement, err := resolveBulkReplacement(tx, replaceWithCategory, ids)
		if err != nil {
			return err
		}
		if err := reassignBulkCategoryTransactions(tx, ids, targets, replacement); err != nil {
			return err
		}
		res := tx.Where("id IN ?", ids).Delete(&db.Category{})
		if res.Error != nil {
			return res.Error
		}
		if int(res.RowsAffected) != len(ids) {
			return &NotFoundError{Message: bulkCategoryNotFoundMessage}
		}
		deletedCount = res.RowsAffected
		return nil
	})
	if err != nil {
		return 0, err
	}
	return deletedCount, nil
}
