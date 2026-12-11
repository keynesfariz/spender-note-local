package db

import (
	"database/sql"
	"embed"
	"errors"
	"fmt"
	"io"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"syscall"

	"github.com/glebarez/sqlite"
	"github.com/golang-migrate/migrate/v4"
	"github.com/golang-migrate/migrate/v4/source/iofs"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

const DefaultLlmBaseURL = "http://localhost:9931/v1"

const defaultDatabasePath = "data/cashnote.db"

const legacyDatabaseName = "spender.db"

func legacyDatabasePath(path string) string {
	return filepath.Join(filepath.Dir(path), legacyDatabaseName)
}

func resolveDatabasePath(envValue string) (string, bool) {
	path := strings.TrimSpace(envValue)
	if path == "" {
		return defaultDatabasePath, false
	}
	return path, true
}

func legacyDatabaseWarning(path string, targetPreExisted bool, legacyExists bool) string {
	if !legacyExists || filepath.Clean(path) == filepath.Clean(legacyDatabasePath(path)) {
		return ""
	}
	legacyPath := legacyDatabasePath(path)
	if !targetPreExisted {
		return fmt.Sprintf("cashnote: opened new database at %s; an older database exists at %s and has not been touched. To keep your existing ledger, set DATABASE_PATH=%s in .env.local and restart.", path, legacyPath, legacyPath)
	}
	return fmt.Sprintf("cashnote: using database at %s; an older database exists at %s and has not been touched. If that older ledger is the one you want, set DATABASE_PATH=%s in .env.local and restart; otherwise ignore this message.", path, legacyPath, legacyPath)
}

func shouldWarnLegacyDatabase(path string, legacyExists bool, targetPreExisted bool, txCount int64) bool {
	if filepath.Clean(path) != filepath.Clean(defaultDatabasePath) || !legacyExists {
		return false
	}
	return !targetPreExisted || txCount == 0
}

func legacyWarningFor(gdb *gorm.DB, path string, targetPreExisted bool) string {
	info, err := os.Stat(legacyDatabasePath(path))
	if err != nil || info.IsDir() {
		return ""
	}
	var txCount int64
	if gdb != nil {
		_ = gdb.Raw("SELECT COUNT(*) FROM transactions").Scan(&txCount).Error
	}
	if !shouldWarnLegacyDatabase(path, true, targetPreExisted, txCount) {
		return ""
	}
	return legacyDatabaseWarning(path, targetPreExisted, true)
}

func warnLegacyDatabase(w io.Writer, gdb *gorm.DB, path string, targetPreExisted bool) {
	if warning := legacyWarningFor(gdb, path, targetPreExisted); warning != "" {
		fmt.Fprintln(w, warning)
	}
}

// LegacyDatabaseWarning reports the same orphaned-ledger condition the
// boot-time stderr warning uses, for surfaces that render it in-app. It
// returns "" when the resolved path is not the default, no legacy file
// sits beside it, or the opened ledger already holds transactions.
func LegacyDatabaseWarning(gdb *gorm.DB) string {
	path, _ := resolveDatabasePath(os.Getenv("DATABASE_PATH"))
	_, err := os.Stat(path)
	return legacyWarningFor(gdb, path, err == nil)
}

//go:embed migrations/*.sql
var migrationsFS embed.FS

var (
	singletonOnce sync.Once
	singletonDB   *gorm.DB
	singletonErr  error
)

func databaseFile(dsn string) (string, error) {
	name, _, _ := strings.Cut(dsn, "?")
	if name == ":memory:" || name == "file::memory:" {
		return "", nil
	}
	if !strings.HasPrefix(dsn, "file:") {
		return name, nil
	}
	uri, err := url.Parse(dsn)
	if err != nil {
		return "", fmt.Errorf("parse database URI: %w", err)
	}
	if uri.Host != "" && uri.Host != "localhost" {
		return "", errors.New("database URI must refer to a local file")
	}
	if uri.Query().Get("mode") == "memory" {
		return "", nil
	}
	if uri.Opaque != "" {
		return url.PathUnescape(uri.Opaque)
	}
	return uri.Path, nil
}

func enforceOwnerPermissions(dbPath string) error {
	if dbPath == "" {
		return nil
	}
	for _, suffix := range []string{"", "-wal", "-shm", ".migrate.lock"} {
		if err := os.Chmod(dbPath+suffix, 0o600); err != nil && !errors.Is(err, os.ErrNotExist) {
			return fmt.Errorf("secure database file: %w", err)
		}
	}
	return nil
}

func withMigrationLock(dbPath string, fn func() error) error {
	if dbPath == "" {
		return fn()
	}
	lockPath := dbPath + ".migrate.lock"
	f, err := os.OpenFile(lockPath, os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return fmt.Errorf("open migration lock file: %w", err)
	}
	defer f.Close()

	if err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX); err != nil {
		return fmt.Errorf("acquire migration flock: %w", err)
	}
	defer func() {
		_ = syscall.Flock(int(f.Fd()), syscall.LOCK_UN)
	}()

	return fn()
}

func tableExists(sqlDB *sql.DB, tableName string) (bool, error) {
	var name string
	err := sqlDB.QueryRow(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`, tableName).Scan(&name)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("check table %s: %w", tableName, err)
	}
	return true, nil
}

func indexExists(sqlDB *sql.DB, indexName string) (bool, error) {
	var name string
	err := sqlDB.QueryRow(`SELECT name FROM sqlite_master WHERE type = 'index' AND name = ?`, indexName).Scan(&name)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("check index %s: %w", indexName, err)
	}
	return true, nil
}

// squashedBaselineFinalVersion is the last version of the feature-split
// baseline set that replaced the pre-squash 000001-000004 history. Stamps
// 1-4 under the old numbering collide with baseline versions 1-5, so a
// database still carrying a legacy stamp must be refused before m.Up()
// can misapply baseline steps and wedge the stamp dirty.
const squashedBaselineFinalVersion = 5

// legacyStamped reports whether a version 1-4 stamp predates the squash.
// A genuinely interrupted fresh install can also sit at versions 1-4, so
// the stamp alone is not enough: each legacy version carries a schema
// marker the baseline never creates (v1: transactions.merchant column;
// v2-v3: idx_transactions_occurred, dropped by old 000004; v4: a
// 000005-only index such as idx_categories_name that only a completed
// old chain produces).
func legacyStamped(sqlDB *sql.DB, version int) (bool, error) {
	switch version {
	case 1:
		var merchantCols int
		if err := sqlDB.QueryRow(`SELECT COUNT(*) FROM pragma_table_info('transactions') WHERE name = 'merchant'`).Scan(&merchantCols); err != nil {
			return false, fmt.Errorf("check legacy v1 marker: %w", err)
		}
		return merchantCols > 0, nil
	case 2, 3:
		return indexExists(sqlDB, "idx_transactions_occurred")
	case 4:
		return indexExists(sqlDB, "idx_categories_name")
	default:
		return false, nil
	}
}

func runMigrations(sqlDB *sql.DB) error {
	srcDriver, err := iofs.New(migrationsFS, "migrations")
	if err != nil {
		return fmt.Errorf("init embedded migration source: %w", err)
	}
	defer srcDriver.Close()

	dbDriver, err := newSQLiteMigrateDriver(sqlDB)
	if err != nil {
		return fmt.Errorf("init sqlite migration driver: %w", err)
	}

	m, err := migrate.NewWithInstance("iofs", srcDriver, "sqlite", dbDriver)
	if err != nil {
		return fmt.Errorf("create migrate instance: %w", err)
	}

	version, _, err := dbDriver.Version()
	if err != nil {
		return fmt.Errorf("read schema version: %w", err)
	}
	if version < 1 {
		hasAppSettings, err := tableExists(sqlDB, "app_settings")
		if err != nil {
			return err
		}
		if hasAppSettings {
			return errors.New("database schema is unversioned; set DATABASE_PATH to a new database file")
		}
	}

	if legacy, err := legacyStamped(sqlDB, version); err != nil {
		return err
	} else if legacy {
		return fmt.Errorf("database schema version %d predates the squashed baseline; prove schema equivalence and re-stamp to version %d, or restore a backup paired with reverting the baseline commits", version, squashedBaselineFinalVersion)
	}

	if err := m.Up(); err != nil && !errors.Is(err, migrate.ErrNoChange) {
		if version > 0 && errors.Is(err, os.ErrNotExist) {
			return fmt.Errorf("database schema version %d is outside the current migration history; restore a backup stamped within the current migration history (for a version-%d stamp from the baseline squash, restore the pre-squash copy together with reverting the baseline commits) instead of pointing DATABASE_PATH at a new file", version, squashedBaselineFinalVersion)
		}
		return fmt.Errorf("apply migrations: %w", err)
	}
	return nil
}

func OpenDatabase(dsn string, recoverStaleRuns bool) (*gorm.DB, error) {
	dbPath, err := databaseFile(dsn)
	if err != nil {
		return nil, err
	}
	if dbPath != "" {
		if err := os.MkdirAll(filepath.Dir(dbPath), 0o700); err != nil {
			return nil, fmt.Errorf("create database directory: %w", err)
		}
	}

	var gdb *gorm.DB
	err = withMigrationLock(dbPath, func() (err error) {
		if dbPath != "" {
			file, err := os.OpenFile(dbPath, os.O_CREATE|os.O_RDONLY, 0o600)
			if err != nil {
				return fmt.Errorf("prepare database file: %w", err)
			}
			if err := file.Close(); err != nil {
				return err
			}
			if err := enforceOwnerPermissions(dbPath); err != nil {
				return err
			}
			if !strings.Contains(dsn, "?") {
				dsn += "?_pragma=journal_mode(WAL)&_pragma=synchronous(NORMAL)&_pragma=foreign_keys(ON)&_pragma=busy_timeout(5000)"
			}
		}

		opened, err := gorm.Open(sqlite.Open(dsn), &gorm.Config{
			Logger: logger.Default.LogMode(logger.Silent),
		})
		if err != nil {
			return fmt.Errorf("open sqlite database: %w", err)
		}

		sqlDB, err := opened.DB()
		if err != nil {
			return fmt.Errorf("get underlying sql.DB: %w", err)
		}
		defer func() {
			if err != nil {
				_ = sqlDB.Close()
			}
		}()
		// SQLite works best with a single writer connection in WAL mode.
		sqlDB.SetMaxOpenConns(1)

		if err := opened.Exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;").Error; err != nil {
			return fmt.Errorf("configure sqlite pragmas: %w", err)
		}

		if err := runMigrations(sqlDB); err != nil {
			return fmt.Errorf("migrate schema: %w", err)
		}

		if err := opened.Exec("INSERT OR IGNORE INTO app_settings (id) VALUES (1)").Error; err != nil {
			return fmt.Errorf("seed app_settings: %w", err)
		}
		if err := opened.Exec("INSERT OR IGNORE INTO gmail_oauth (id, status) VALUES (1, 'disconnected')").Error; err != nil {
			return fmt.Errorf("seed gmail_oauth: %w", err)
		}

		if recoverStaleRuns {
			if err := recoverInterruptedSyncRuns(opened); err != nil {
				return err
			}
		}

		if err := enforceOwnerPermissions(dbPath); err != nil {
			return err
		}

		gdb = opened
		return nil
	})
	if err != nil {
		return nil, err
	}
	return gdb, nil
}

func openSingletonDB(recoverStaleRuns bool) (*gorm.DB, error) {
	singletonOnce.Do(func() {
		dbPath, _ := resolveDatabasePath(os.Getenv("DATABASE_PATH"))
		_, statErr := os.Stat(dbPath)
		targetPreExisted := statErr == nil
		singletonDB, singletonErr = OpenDatabase(dbPath, recoverStaleRuns)
		if singletonErr == nil {
			warnLegacyDatabase(os.Stderr, singletonDB, dbPath, targetPreExisted)
		}
	})
	return singletonDB, singletonErr
}

func GetDB() (*gorm.DB, error) {
	return openSingletonDB(false)
}

// GetDBWithRecovery is called by the sync route process on boot to recover any
// stale running sync_runs left over from a previous server restart.
func GetDBWithRecovery() (*gorm.DB, error) {
	return openSingletonDB(true)
}
