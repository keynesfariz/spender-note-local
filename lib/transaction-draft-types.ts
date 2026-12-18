import type {
  AccountOption,
  TagSummary,
  TransactionEnrichmentPreview,
  TransactionListItem,
} from "./api/types.generated"
import { DEFAULT_CATEGORY } from "./categories"
import type { NumberFormatConfig } from "./number-format"

export const UNASSIGNED_ACCOUNT = "__unassigned__"

export function normalizeAccountId(
  accountId: string | null | undefined
): string | null {
  if (!accountId || accountId === UNASSIGNED_ACCOUNT) return null
  return accountId
}

export type InspectorDraftField =
  | "remark"
  | "amount"
  | "category"
  | "tags"
  | "account"
  | "date"
  | "note"
  | "conversion"

export type MagicField =
  | "Remark"
  | "Category"
  | "Date"
  | "Time"
  | "Note"
  | "Tags"

export type TransactionDraftBaseline = {
  key: string
  currency: string
  date: string
  time: string
  timezone?: string | null
}

export type TransactionDraftEditableValues = {
  remark: string
  remarkUserEdited: boolean
  amount: string
  category: string
  selectedTagIds: string[]
  draftTagNames: string[]
  accountId: string | null
  date: string
  time: string
  note: string
  convertToLocalCurrency: boolean
}

export type TransactionDraftState = TransactionDraftEditableValues & {
  baseline: TransactionDraftBaseline | null
  edits: ReadonlySet<InspectorDraftField>
  tagCreatePending: boolean
  magicStatus: string | null
  magicChangedFields: ReadonlySet<MagicField>
}

export type TransactionDraftAction =
  | {
      type: "reset_inspector"
      tx: TransactionListItem
      timezone?: string | null
      numberFormat: NumberFormatConfig
    }
  | {
      type: "reset_combine"
      transactions: readonly TransactionListItem[]
      timezone?: string | null
      accounts?: readonly AccountOption[]
    }
  | {
      type: "edit"
      field: InspectorDraftField
      patch:
        | Partial<TransactionDraftEditableValues>
        | ((
            current: TransactionDraftEditableValues
          ) => Partial<TransactionDraftEditableValues>)
    }
  | {
      type: "set_tag_create_pending"
      pending: boolean
    }
  | {
      type: "magic_start"
    }
  | {
      type: "magic_apply"
      preview: TransactionEnrichmentPreview
      knownTags: readonly TagSummary[]
      timezone?: string | null
    }
  | {
      type: "magic_clear"
    }

export function createEmptyDraft(): TransactionDraftState {
  return {
    baseline: null,
    edits: new Set<InspectorDraftField>(),
    remark: "",
    remarkUserEdited: false,
    amount: "",
    category: DEFAULT_CATEGORY,
    selectedTagIds: [],
    draftTagNames: [],
    accountId: null,
    date: "",
    time: "00:00",
    note: "",
    convertToLocalCurrency: false,
    tagCreatePending: false,
    magicStatus: null,
    magicChangedFields: new Set<MagicField>(),
  }
}
