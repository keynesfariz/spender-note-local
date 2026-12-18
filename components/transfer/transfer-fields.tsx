import { memo, useId } from "react"
import { AmountInput } from "@/components/amount-input"
import { DatePicker } from "@/components/date-picker"
import { Field, FieldLabel } from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import type { AccountSummary } from "@/lib/api/types.generated"
import {
  SkippedPaymentEvidence,
  TransferMatchPicker,
} from "./transfer-match-picker"
import type { Draft, TransferTarget } from "./transfer-draft"

const TRANSFER_ACTION_OPTIONS = [
  { value: "record", label: "Record transfer" },
  { value: "match", label: "Match an existing transfer" },
] as const

function dateTimePickerProps(
  current: Draft["dateTime"],
  onChange: (value: Draft["dateTime"]) => void
) {
  return {
    value: current.date,
    onChange: (date: string) =>
      onChange({ date, time: date ? current.time : "" }),
    time: {
      value: current.time,
      onChange: (time: string) => onChange({ ...current, time }),
      step: 1,
    },
  }
}

function hasEmailEvidence(target: TransferTarget): boolean {
  if (target.emailIds?.length || target.skippedEmailId) return true
  return (
    target.transaction?.kind === "expense" && target.transaction.sourceCount > 0
  )
}

function getPreviousSourceCurrency(
  from: AccountSummary | undefined,
  target: TransferTarget
): string | undefined {
  return from?.currency ?? target.currency ?? target.transaction?.currency
}

function buildFromAccountPatch(
  accountId: string,
  draft: Draft,
  from: AccountSummary | undefined,
  accounts: AccountSummary[],
  target: TransferTarget
): Partial<Draft> {
  const next = accounts.find((account) => account.id === accountId)
  const previousCurrency = getPreviousSourceCurrency(from, target)
  const shouldClearAmount =
    previousCurrency !== undefined && previousCurrency !== next?.currency
  const sameDestination = draft.to === accountId

  return {
    from: accountId,
    to: sameDestination ? "" : draft.to,
    amount: shouldClearAmount ? "" : draft.amount,
    received: sameDestination ? "" : draft.received,
  }
}

interface AccountOption {
  value: string
  label: string
  type: AccountSummary["type"]
}

function PostingTimesDetails({
  id,
  draft,
  setDraft,
  disabled,
}: {
  id: string
  draft: Draft
  setDraft: (patch: Partial<Draft>) => void
  disabled: boolean
}) {
  const hasPostingDates = Boolean(
    draft.sourcePosted.date || draft.destinationPosted.date
  )

  return (
    <details
      className="space-y-3 sm:col-span-2"
      open={hasPostingDates || undefined}
    >
      <summary className="cursor-pointer text-sm font-medium">
        Posting times if different
      </summary>
      <p className="text-sm text-muted-foreground">
        Each account uses the transaction time when its posting time is blank.
      </p>
      <Field>
        <FieldLabel htmlFor={`${id}-source-posted`}>
          Source posting date and time
        </FieldLabel>
        <DatePicker
          id={`${id}-source-posted`}
          ariaLabel="Source posting date and time"
          placeholder="Use transaction date and time"
          clearable
          disabled={disabled}
          {...dateTimePickerProps(draft.sourcePosted, (sourcePosted) =>
            setDraft({ sourcePosted })
          )}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor={`${id}-destination-posted`}>
          Destination posting date and time
        </FieldLabel>
        <DatePicker
          id={`${id}-destination-posted`}
          ariaLabel="Destination posting date and time"
          placeholder="Use transaction date and time"
          clearable
          disabled={disabled}
          {...dateTimePickerProps(
            draft.destinationPosted,
            (destinationPosted) => setDraft({ destinationPosted })
          )}
        />
      </Field>
    </details>
  )
}

function buildToAccountPatch(
  accountId: string,
  draft: Draft,
  to: AccountSummary | undefined,
  accounts: AccountSummary[]
): Partial<Draft> {
  const next = accounts.find((account) => account.id === accountId)
  return {
    to: accountId,
    received: to?.currency !== next?.currency ? "" : draft.received,
  }
}

function TransferAccountSelectField({
  id,
  label,
  items,
  value,
  disabled,
  onValueChange,
}: {
  id: string
  label: string
  items: AccountOption[]
  value: string
  disabled: boolean
  onValueChange: (value: string) => void
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select
        items={items}
        required
        disabled={disabled}
        value={value || null}
        onValueChange={(nextValue) => onValueChange(nextValue ?? "")}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue placeholder="Choose an account" />
        </SelectTrigger>
        <SelectContent>
          {items.map(({ value: optionValue, label: optionLabel }) => (
            <SelectItem key={optionValue} value={optionValue}>
              {optionLabel}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}

function TransferAmountFields({
  id,
  draft,
  from,
  to,
  sourceCurrency,
  setDraft,
}: {
  id: string
  draft: Draft
  from: AccountSummary | undefined
  to: AccountSummary | undefined
  sourceCurrency: string
  setDraft: (patch: Partial<Draft>) => void
}) {
  const crossCurrency = Boolean(from && to && from.currency !== to.currency)

  return (
    <>
      <Field>
        <FieldLabel htmlFor={`${id}-amount`}>
          Amount sent{from && ` (${from.currency})`}
        </FieldLabel>
        <AmountInput
          id={`${id}-amount`}
          required
          currency={sourceCurrency}
          value={draft.amount}
          onValueChange={(amount) => setDraft({ amount })}
        />
      </Field>
      {crossCurrency && to && (
        <Field>
          <FieldLabel htmlFor={`${id}-received`}>
            Amount received ({to.currency})
          </FieldLabel>
          <AmountInput
            id={`${id}-received`}
            required
            currency={to.currency}
            value={draft.received}
            onValueChange={(received) => setDraft({ received })}
          />
        </Field>
      )}
    </>
  )
}

function TransferRecordFields({
  id,
  draft,
  setDraft,
  target,
  accounts,
  disabled,
}: {
  id: string
  draft: Draft
  setDraft: (patch: Partial<Draft>) => void
  target: TransferTarget
  accounts: AccountSummary[]
  disabled: boolean
}) {
  const from = accounts.find((account) => account.id === draft.from)
  const to = accounts.find((account) => account.id === draft.to)
  const accountItems: AccountOption[] = accounts.map((account) => ({
    value: account.id,
    label: `${account.name} (${account.currency})`,
    type: account.type,
  }))
  const destinationItems = accountItems.filter(
    (account) =>
      account.value !== draft.from &&
      (!target.cardPayment || account.type === "credit_card")
  )

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <TransferAccountSelectField
        id={`${id}-from`}
        label="From account"
        items={accountItems}
        value={draft.from}
        disabled={disabled}
        onValueChange={(value) =>
          setDraft(buildFromAccountPatch(value, draft, from, accounts, target))
        }
      />
      <TransferAccountSelectField
        id={`${id}-to`}
        label={target.cardPayment ? "Credit card" : "To account"}
        items={destinationItems}
        value={draft.to}
        disabled={disabled}
        onValueChange={(value) =>
          setDraft(buildToAccountPatch(value, draft, to, accounts))
        }
      />
      <TransferAmountFields
        id={id}
        draft={draft}
        from={from}
        to={to}
        sourceCurrency={getPreviousSourceCurrency(from, target) ?? ""}
        setDraft={setDraft}
      />
      <Field className="sm:col-span-2">
        <FieldLabel htmlFor={`${id}-date`}>
          Transaction date and time
        </FieldLabel>
        <DatePicker
          id={`${id}-date`}
          ariaLabel="Transaction date and time"
          disabled={disabled}
          {...dateTimePickerProps(draft.dateTime, (dateTime) =>
            setDraft({ dateTime })
          )}
        />
      </Field>
      <PostingTimesDetails
        id={id}
        draft={draft}
        setDraft={setDraft}
        disabled={disabled}
      />
      <Field className="sm:col-span-2">
        <FieldLabel htmlFor={`${id}-note`}>Note</FieldLabel>
        <Textarea
          id={`${id}-note`}
          value={draft.note}
          onChange={(event) => setDraft({ note: event.target.value })}
        />
      </Field>
    </div>
  )
}

export const TransferFields = memo(function TransferFields({
  index,
  draft,
  updateDraft,
  target,
  accounts,
  disabled,
  timezone,
}: {
  index: number
  draft: Draft
  updateDraft: (index: number, patch: Partial<Draft>) => void
  target: TransferTarget
  accounts: AccountSummary[]
  disabled: boolean
  timezone?: string | null
}) {
  const id = useId()
  const setDraft = (patch: Partial<Draft>) => updateDraft(index, patch)

  return (
    <fieldset disabled={disabled} className="space-y-4">
      {target.title && (
        <legend className="px-1 text-sm font-medium">{target.title}</legend>
      )}
      {target.skippedEmailId && (
        <SkippedPaymentEvidence emailId={target.skippedEmailId} />
      )}
      {hasEmailEvidence(target) && (
        <Field>
          <FieldLabel htmlFor={`${id}-action`}>Action</FieldLabel>
          <Select
            items={TRANSFER_ACTION_OPTIONS}
            value={draft.mode}
            disabled={disabled}
            onValueChange={(mode) => {
              if (mode) setDraft({ mode })
            }}
          >
            <SelectTrigger id={`${id}-action`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TRANSFER_ACTION_OPTIONS.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      )}
      <TransferMatchPicker
        active={draft.mode === "match"}
        key={target.cardPayment ? "card-payment" : "transfer"}
        cardPayment={target.cardPayment}
        matchId={draft.matchId}
        name={`${id}-match`}
        onMatchChange={(matchId) => setDraft({ matchId })}
        timezone={timezone}
      />
      {draft.mode === "record" && (
        <TransferRecordFields
          id={id}
          draft={draft}
          setDraft={setDraft}
          target={target}
          accounts={accounts}
          disabled={disabled}
        />
      )}
    </fieldset>
  )
})
