package main

import (
	"bytes"
	"flag"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"reflect"
	"strings"

	"cashnote/internal/db"
	"cashnote/internal/domain"
	"cashnote/internal/syncrunner"
)

type structSpec struct {
	tsName    string
	goType    reflect.Type
	overrides map[string]string
}

var separatorOverrides = map[string]string{
	"thousand_separator": "ThousandSeparator",
	"decimal_separator":  "DecimalSeparator",
}

func withSeparatorOverrides(extra map[string]string) map[string]string {
	merged := maps.Clone(separatorOverrides)
	maps.Copy(merged, extra)
	return merged
}

var typeSpecs = []structSpec{
	{
		tsName: "AccountIdentifierInput",
		goType: reflect.TypeOf(domain.AccountIdentifierInput{}),
	},
	{
		tsName: "AccountIdentifierRow",
		goType: reflect.TypeOf(db.AccountIdentifier{}),
	},
	{
		tsName: "ReconciliationRow",
		goType: reflect.TypeOf(db.AccountReconciliation{}),
	},
	{
		tsName: "BillingCycleSpendSummary",
		goType: reflect.TypeOf(domain.BillingCycleSpendSummary{}),
	},
	{
		tsName: "CreditCardBillingCycleSummary",
		goType: reflect.TypeOf(domain.CreditCardBillingCycleSummary{}),
	},
	{
		tsName: "AccountSummary",
		goType: reflect.TypeOf(domain.AccountSummary{}),
		overrides: map[string]string{
			"type":   "AccountType",
			"status": "AccountStatus",
		},
	},
	{
		tsName: "CountryLocaleInfo",
		goType: reflect.TypeOf(domain.CountryLocaleInfo{}),
	},
	{
		tsName: "AccountOption",
		goType: reflect.TypeOf(domain.AccountOption{}),
		overrides: map[string]string{
			"status": "AccountStatus",
		},
	},
	{
		tsName: "EmptiedProvisionalAccount",
		goType: reflect.TypeOf(domain.EmptiedProvisionalAccount{}),
	},
	{
		tsName: "BulkUpdateTransactionsResult",
		goType: reflect.TypeOf(domain.BulkUpdateTransactionsResult{}),
	},
	{tsName: "TransactionInspectorSource", goType: reflect.TypeOf(domain.TransactionInspectorSource{})},
	{tsName: "TransactionInspectorNeighbors", goType: reflect.TypeOf(domain.TransactionInspectorNeighbors{})},
	{tsName: "TransactionInspectorView", goType: reflect.TypeOf(domain.TransactionInspectorView{})},
	{tsName: "TransactionSourceBody", goType: reflect.TypeOf(domain.TransactionSourceBody{})},
	{
		tsName:    "AppLocaleView",
		goType:    reflect.TypeOf(domain.AppLocaleView{}),
		overrides: separatorOverrides,
	},
	{
		tsName: "SavedSettingsView",
		goType: reflect.TypeOf(domain.SavedSettingsView{}),
		overrides: withSeparatorOverrides(map[string]string{
			"llm_provider": `"openai_compatible"`,
		}),
	},
	{tsName: "ModelDiscoveryView", goType: reflect.TypeOf(domain.ModelDiscoveryView{})},
	{
		tsName: "AppSettingsView",
		goType: reflect.TypeOf(domain.AppSettingsView{}),
		overrides: withSeparatorOverrides(map[string]string{
			"llm_provider": `"openai_compatible"`,
		}),
	},
	{
		tsName: "SenderRecord",
		goType: reflect.TypeOf(db.Sender{}),
		overrides: map[string]string{
			"role_hint": `"auto" | "card_charge" | "receipt"`,
			"enabled":   `0 | 1`,
		},
	},
	{
		tsName: "GmailStatusView",
		goType: reflect.TypeOf(domain.GmailStatusView{}),
		overrides: map[string]string{
			"status": `"disconnected" | "connected" | "expired"`,
		},
	},
	{
		tsName: "SpendingGroupRow",
		goType: reflect.TypeOf(domain.SpendingGroupRow{}),
	},
	{
		tsName: "DailySpendingPoint",
		goType: reflect.TypeOf(domain.DailySpendingPoint{}),
	},
	{
		tsName: "MonthlyTrendPoint",
		goType: reflect.TypeOf(domain.MonthlyTrendPoint{}),
	},
	{
		tsName: "MonthlySpendingSummary",
		goType: reflect.TypeOf(domain.MonthlySpendingSummary{}),
	},
	{
		tsName: "CategorySummary",
		goType: reflect.TypeOf(domain.CategorySummary{}),
		overrides: map[string]string{
			"is_system": `0 | 1`,
		},
	},
	{
		tsName: "TagSummary",
		goType: reflect.TypeOf(domain.TagSummary{}),
	},
	{
		tsName: "TransactionTagItem",
		goType: reflect.TypeOf(domain.TransactionTagItem{}),
	},
	{
		tsName: "TransactionListItem",
		goType: reflect.TypeOf(domain.TransactionListItem{}),
		overrides: map[string]string{
			"source_type":     `"gmail" | "manual"`,
			"manual_override": `0 | 1`,
			"reviewed":        `0 | 1`,
			"sourceRoles":     `Array<"card_charge" | "receipt">`,
		},
	},
	{
		tsName: "MergeTransactionResult",
		goType: reflect.TypeOf(domain.MergeTransactionResult{}),
		overrides: map[string]string{
			"source_type":     `"gmail" | "manual"`,
			"manual_override": `0 | 1`,
			"reviewed":        `0 | 1`,
			"sourceRoles":     `Array<"card_charge" | "receipt">`,
		},
	},
	{
		tsName: "GhostRowItem",
		goType: reflect.TypeOf(domain.GhostRowItem{}),
	},
	{
		tsName: "PaginatedSkippedTransactionsResponse",
		goType: reflect.TypeOf(domain.PaginatedSkippedTransactionsResponse{}),
	},
	{tsName: "LedgerScope", goType: reflect.TypeOf(domain.LedgerScope{})},
	{
		tsName: "PaginatedTransactionsResponse",
		goType: reflect.TypeOf(domain.PaginatedTransactionsResponse{}),
	},
	{
		tsName: "ApplyTriageVerdictInput",
		goType: reflect.TypeOf(domain.ApplyTriageVerdictInput{}),
		overrides: map[string]string{
			"action": `"promote" | "ignore"`,
		},
	},
	{
		tsName: "TriagePriorPolicyState",
		goType: reflect.TypeOf(domain.TriagePriorPolicyState{}),
		overrides: map[string]string{
			"action": `"admit" | "ignore" | ""`,
		},
	},
	{
		tsName: "TriageUndoPayload",
		goType: reflect.TypeOf(domain.TriageUndoPayload{}),
		overrides: map[string]string{
			"action": `"promote" | "ignore"`,
		},
	},
	{
		tsName: "TriageUndoInput",
		goType: reflect.TypeOf(domain.TriageUndoInput{}),
	},
	{
		tsName: "TriageUndoResult",
		goType: reflect.TypeOf(domain.TriageUndoResult{}),
	},
	{
		tsName: "SenderTriagePolicyView",
		goType: reflect.TypeOf(domain.SenderTriagePolicyView{}),
		overrides: map[string]string{
			"action": `"admit" | "ignore"`,
		},
	},
	{
		tsName: "TriageVerdictResult",
		goType: reflect.TypeOf(domain.TriageVerdictResult{}),
	},
	{
		tsName: "UpdateTriagePolicyInput",
		goType: reflect.TypeOf(domain.UpdateTriagePolicyInput{}),
		overrides: map[string]string{
			"action": `"admit" | "ignore"`,
		},
	},
	{
		tsName: "DeleteTriagePolicyResult",
		goType: reflect.TypeOf(domain.DeleteTriagePolicyResult{}),
	},
	{
		tsName: "IgnoredEmailItem",
		goType: reflect.TypeOf(domain.IgnoredEmailItem{}),
	},
	{
		tsName: "PaginatedIgnoredEmailsResponse",
		goType: reflect.TypeOf(domain.PaginatedIgnoredEmailsResponse{}),
	},
	{
		tsName: "PromoteIgnoredEmailResult",
		goType: reflect.TypeOf(domain.PromoteIgnoredEmailResult{}),
	},
	{
		tsName: "TransactionEnrichmentPreview",
		goType: reflect.TypeOf(domain.TransactionEnrichmentPreview{}),
	},
	{
		tsName: "SyncRunRow",
		goType: reflect.TypeOf(db.SyncRun{}),
		overrides: map[string]string{
			"status": `"running" | "completed" | "partial_error" | "failed" | "cancelled" | "interrupted"`,
			"phase":  `"preflight" | "fetching" | "syncing" | "extracting" | "done"`,
		},
	},
	{
		tsName: "SyncStatusView",
		goType: reflect.TypeOf(syncrunner.SyncStatusView{}),
	},
}

func generateTypeScript() string {
	knownNames := make(map[reflect.Type]string, len(typeSpecs))
	for _, spec := range typeSpecs {
		knownNames[spec.goType] = spec.tsName
	}

	var buf bytes.Buffer
	buf.WriteString("// Code generated by cmd/gen-ts-types; DO NOT EDIT.\n")
	buf.WriteString("// Run `bun run generate:types` to regenerate.\n\n")
	buf.WriteString(`export type AccountType = "credit_card" | "debit_card" | "digital_wallet"` + "\n")
	buf.WriteString(`export type AccountStatus = "provisional" | "confirmed"` + "\n")
	buf.WriteString(`export type ThousandSeparator = "," | "." | " " | "'" | ""` + "\n")
	buf.WriteString(`export type DecimalSeparator = "." | ","` + "\n")

	for _, spec := range typeSpecs {
		buf.WriteString("\nexport interface ")
		buf.WriteString(spec.tsName)
		buf.WriteString(" {\n")
		writeStructFields(&buf, spec.goType, spec.overrides, knownNames)
		buf.WriteString("}\n")
	}

	return buf.String()
}

func writeStructFields(buf *bytes.Buffer, t reflect.Type, overrides map[string]string, knownNames map[reflect.Type]string) {
	for i := 0; i < t.NumField(); i++ {
		f := t.Field(i)
		if !f.IsExported() {
			continue
		}
		jsonTag := f.Tag.Get("json")
		if jsonTag == "-" {
			continue
		}
		if f.Anonymous && f.Type.Kind() == reflect.Struct && jsonTag == "" {
			writeStructFields(buf, f.Type, overrides, knownNames)
			continue
		}

		name := f.Name
		optional := false
		if jsonTag != "" {
			parts := strings.Split(jsonTag, ",")
			if parts[0] != "" {
				name = parts[0]
			}
			for _, opt := range parts[1:] {
				if opt == "omitempty" {
					optional = true
				}
			}
		}

		tsType := goTypeToTS(f.Type, knownNames)
		if override, ok := overrides[name]; ok {
			tsType = override
		}

		optMark := ""
		if optional {
			optMark = "?"
		}
		fmt.Fprintf(buf, "  %s%s: %s\n", name, optMark, tsType)
	}
}

func goTypeToTS(t reflect.Type, knownNames map[reflect.Type]string) string {
	if t.Kind() == reflect.Ptr {
		return goTypeToTS(t.Elem(), knownNames) + " | null"
	}
	if name, ok := knownNames[t]; ok {
		return name
	}
	switch t.Kind() {
	case reflect.String:
		return "string"
	case reflect.Bool:
		return "boolean"
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64,
		reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64,
		reflect.Float32, reflect.Float64:
		return "number"
	case reflect.Slice, reflect.Array:
		return goTypeToTS(t.Elem(), knownNames) + "[]"
	case reflect.Map:
		return "Record<string, " + goTypeToTS(t.Elem(), knownNames) + ">"
	default:
		return "unknown"
	}
}

func main() {
	outPath := flag.String("out", "lib/api/types.generated.ts", "output TypeScript file path")
	check := flag.Bool("check", false, "verify that the generated file is up to date without modifying it")
	flag.Parse()

	generated := generateTypeScript()

	if *check {
		existing, err := os.ReadFile(*outPath)
		if err != nil {
			fmt.Fprintf(os.Stderr, "check failed: could not read %s: %v\n", *outPath, err)
			os.Exit(1)
		}
		if string(existing) != generated {
			fmt.Fprintf(os.Stderr, "check failed: %s is out of date; run `bun run generate:types`\n", *outPath)
			os.Exit(1)
		}
		return
	}

	if err := os.MkdirAll(filepath.Dir(*outPath), 0o755); err != nil {
		fmt.Fprintf(os.Stderr, "failed to create output directory: %v\n", err)
		os.Exit(1)
	}
	if err := os.WriteFile(*outPath, []byte(generated), 0o644); err != nil {
		fmt.Fprintf(os.Stderr, "failed to write %s: %v\n", *outPath, err)
		os.Exit(1)
	}
}
