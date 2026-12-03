import {
  CircleExclamationPoint,
  Clipboard,
  ClipboardCheck,
  MailIcon,
} from "lucide-react"
import { useId, useMemo, type ComponentProps, type ReactNode } from "react"

import { CategoryField } from "@/components/categories/category-field"
import { DatePicker } from "@/components/date-picker"
import { IconTooltip } from "@/components/icon-tooltip"
import { UNASSIGNED_ACCOUNT, type MagicField } from "@/lib/transaction-draft"
import { TagMultiSelect } from "@/components/tags/tag-multi-select"
import { Badge } from "@/components/ui/badge"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import type { AccountOption, CategorySummary } from "@/lib/api/types.generated"

export { UNASSIGNED_ACCOUNT }

export type TransactionFormValues = {
  remark: string
  amount?: string
  category: string
  accountId: string
  date: string
  time?: string
}

export type TransactionFormOptions = {
  categories?: CategorySummary[]
  accounts: AccountOption[]
  tagPicker?: ComponentProps<typeof TagMultiSelect>
  tagPickerKey?: string
}

export type TransactionFormHandlers = {
  onRemarkChange: (value: string) => void
  onAmountChange?: (value: string) => void
  onCategoryChange: (value: string) => void
  onAccountChange: (value: string) => void
  onDateChange: (value: string) => void
  onTimeChange?: (value: string) => void
}

export type TransactionFormMeta = {
  remarkRequired?: boolean
  remarkPlaceholder?: string
  remarkError?: string | null
  currency?: string
  amountInputProps?: Pick<
    ComponentProps<typeof Input>,
    "className" | "onBlur" | "placeholder"
  >
  receivingAccount?: boolean
  missingAccountLabel?: string | null
  paymentMethod?: string | null
  dateLabel: string
  dateAriaLabel?: string
  inert?: boolean
  validFields?: ReadonlySet<MagicField>
}

type TransactionFormFieldsProps = {
  values: TransactionFormValues
  options: TransactionFormOptions
  handlers: TransactionFormHandlers
  meta: TransactionFormMeta
}

export function TransactionFormFields({
  values,
  options,
  handlers,
  meta,
}: TransactionFormFieldsProps) {
  const { remark, amount, category, accountId, date, time } = values
  const { categories, accounts, tagPicker, tagPickerKey } = options
  const {
    onRemarkChange,
    onAmountChange,
    onCategoryChange,
    onAccountChange,
    onDateChange,
    onTimeChange,
  } = handlers
  const {
    remarkRequired,
    remarkPlaceholder,
    remarkError,
    currency,
    amountInputProps,
    receivingAccount,
    missingAccountLabel,
    paymentMethod,
    dateLabel,
    dateAriaLabel = dateLabel,
    inert,
    validFields,
  } = meta

  const amountId = useId()
  const descriptionId = useId()
  const dateId = useId()
  const accountItems = useMemo(() => {
    const items = [
      {
        value: UNASSIGNED_ACCOUNT,
        label: receivingAccount ? "Choose an account" : "Unassigned",
      },
      ...accounts.map((account) => ({
        value: account.id,
        label: account.name,
      })),
    ]
    if (!items.some((item) => item.value === accountId)) {
      items.push({
        value: accountId,
        label: missingAccountLabel || "Unknown account",
      })
    }
    return items
  }, [accounts, accountId, missingAccountLabel, receivingAccount])

  return (
    <div className="grid gap-4 sm:grid-cols-2" inert={inert}>
      <Field
        className="sm:col-span-2"
        data-valid={validFields?.has("Remark") || undefined}
        data-invalid={Boolean(remarkError) || undefined}
      >
        <FieldLabel htmlFor={descriptionId}>Remark</FieldLabel>
        <Input
          id={descriptionId}
          type="text"
          required={remarkRequired}
          aria-invalid={Boolean(remarkError) || undefined}
          value={remark}
          placeholder={remarkPlaceholder}
          onChange={(event) => onRemarkChange(event.target.value)}
        />
        {remarkError ? <FieldError>{remarkError}</FieldError> : null}
      </Field>
      {amount !== undefined && onAmountChange ? (
        <Field>
          <FieldLabel htmlFor={amountId}>Amount ({currency})</FieldLabel>
          <Input
            {...amountInputProps}
            id={amountId}
            type="text"
            inputMode="decimal"
            required
            value={amount}
            onChange={(event) => onAmountChange(event.target.value)}
          />
        </Field>
      ) : null}
      <Field className={amount === undefined ? "sm:col-span-2" : undefined}>
        <FieldLabel>
          <span>{receivingAccount ? "Receiving account" : "Account"}</span>
          {paymentMethod ? (
            <IconTooltip label={`Extracted payment method: ${paymentMethod}`}>
              <CircleExclamationPoint className="size-3.5" />
            </IconTooltip>
          ) : null}
        </FieldLabel>
        <Select
          items={accountItems}
          value={accountId}
          onValueChange={(value) =>
            onAccountChange(value ?? UNASSIGNED_ACCOUNT)
          }
        >
          <SelectTrigger
            className="w-full"
            aria-label={receivingAccount ? "Receiving account" : "Account"}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {accountItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <Field
        data-valid={
          validFields?.has("Date") || validFields?.has("Time") || undefined
        }
      >
        <FieldLabel htmlFor={dateId}>{dateLabel}</FieldLabel>
        <DatePicker
          id={dateId}
          value={date}
          onChange={onDateChange}
          ariaLabel={dateAriaLabel}
          time={
            time !== undefined && onTimeChange
              ? { value: time, onChange: onTimeChange }
              : undefined
          }
          disabled={inert}
        />
      </Field>

      <CategoryField
        categories={categories}
        value={category}
        onChange={onCategoryChange}
        valid={validFields?.has("Category")}
      />

      <TransactionTagsField
        valid={validFields?.has("Tags")}
        picker={tagPicker}
        pickerKey={tagPickerKey}
      />
    </div>
  )
}

export function TransactionTagsField({
  valid,
  picker,
  pickerKey,
}: {
  valid?: boolean
  picker?: ComponentProps<typeof TagMultiSelect>
  pickerKey?: string | null
}) {
  return (
    <Field className="sm:col-span-2" data-valid={valid || undefined}>
      <FieldLabel>Tags</FieldLabel>
      {picker && <TagMultiSelect key={pickerKey} {...picker} />}
    </Field>
  )
}

function TransactionNoteField({
  value,
  onChange,
  disabled,
  valid,
}: {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  valid?: boolean
}) {
  const id = useId()

  return (
    <Field data-valid={valid || undefined}>
      <FieldLabel htmlFor={id}>Note</FieldLabel>
      <Textarea
        id={id}
        rows={8}
        className="min-h-40"
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  )
}

export function TransactionForm({
  details,
  note,
  noteActions,
  sourceTab,
  ...tabs
}: {
  details: ReactNode
  note: ComponentProps<typeof TransactionNoteField>
  noteActions?: ReactNode
  sourceTab?: { count: number; content?: ReactNode }
} & Pick<ComponentProps<typeof Tabs>, "value" | "onValueChange">) {
  return (
    <Tabs className="gap-4" defaultValue="details" {...tabs}>
      <TabsList
        variant="line"
        className="max-w-full overflow-x-auto"
        aria-label="Transaction detail sections"
      >
        <TabsTrigger value="details">Details</TabsTrigger>
        <TabsTrigger value="note">
          {note.value.trim() ? <ClipboardCheck /> : <Clipboard />}
          <span>Note</span>
        </TabsTrigger>
        {sourceTab ? (
          <TabsTrigger value="sources">
            <MailIcon className="size-3.5" />
            <span>Source emails</span>
            <Badge variant="secondary" className="tabular-nums">
              {sourceTab.count}
            </Badge>
          </TabsTrigger>
        ) : null}
      </TabsList>
      <TabsContent value="details" keepMounted>
        {details}
      </TabsContent>
      <TabsContent value="note" className="space-y-6">
        <TransactionNoteField {...note} />
        {noteActions}
      </TabsContent>
      {sourceTab ? (
        <TabsContent value="sources" className="space-y-3">
          {sourceTab.content ?? (
            <p className="text-sm text-muted-foreground">
              No source emails attached (manual transaction).
            </p>
          )}
        </TabsContent>
      ) : null}
    </Tabs>
  )
}
