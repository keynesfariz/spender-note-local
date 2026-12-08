import {
  AlertCircleIcon,
  AlertTriangleIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ClipboardPasteIcon,
  FileJsonIcon,
  FileUpIcon,
  XIcon,
} from "lucide-react"
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react"
import { useShallow } from "zustand/react/shallow"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { getAccountTypeBadgeClass } from "@/lib/account-type-badge"
import type { ParsedManualImportRow } from "@/lib/manual-import"
import {
  useManualImportStore,
  type ManualImportParseContext,
} from "@/stores/manual-import-store"
import {
  deriveValidationState,
  openOrValidatePreview,
} from "./import-validation-helpers"

function JsonFileDropzone({
  uploadedFileName,
  onSelectFile,
}: {
  uploadedFileName: string | null
  onSelectFile: (file: File) => void
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [isDragging, setIsDragging] = useState(false)

  function handleFileUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (file) onSelectFile(file)
  }

  function onDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    if (!isDragging) setIsDragging(true)
  }

  function onDragLeave(event: DragEvent<HTMLDivElement>) {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
    setIsDragging(false)
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setIsDragging(false)
    const file = event.dataTransfer.files?.[0]
    if (file) onSelectFile(file)
  }

  return (
    <div className="space-y-2">
      <span className="text-sm leading-none font-medium">Upload JSON file</span>
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload JSON file by clicking or dragging and dropping"
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            fileInputRef.current?.click()
          }
        }}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed px-4 py-6 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
          isDragging
            ? "border-primary bg-primary/8"
            : "border-border bg-muted/20 hover:border-foreground/30 hover:bg-muted/40"
        }`}
      >
        <input
          ref={fileInputRef}
          id="json-file-upload"
          type="file"
          accept=".json,application/json"
          tabIndex={-1}
          aria-hidden="true"
          onChange={handleFileUpload}
          className="sr-only"
        />
        <FileJsonIcon
          className={`size-5 ${isDragging ? "text-primary" : "text-muted-foreground"}`}
          aria-hidden="true"
        />
        {uploadedFileName ? (
          <p className="font-mono text-xs font-medium text-foreground">
            {uploadedFileName}
          </p>
        ) : (
          <p className="text-sm font-medium text-foreground">
            Drop a <code>.json</code> file here, or click to browse
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          {uploadedFileName
            ? "Drop another file or click to replace"
            : "Automatically advances to preview once parsed"}
        </p>
      </div>
    </div>
  )
}

function InvalidRowsBanner({
  invalidRows,
}: {
  invalidRows: ReadonlyArray<ParsedManualImportRow>
}) {
  if (invalidRows.length === 0) return null

  return (
    <div className="rounded-2xl border border-warning-border bg-warning px-3.5 py-2.5 text-xs text-warning-foreground">
      <div className="flex items-center gap-1.5 font-medium">
        <AlertTriangleIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <span>
          {invalidRows.length} invalid{" "}
          {invalidRows.length === 1 ? "row" : "rows"} from last preview
        </span>
      </div>
      <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
        {invalidRows.slice(0, 5).map((row) => (
          <li key={row.index}>
            Row {row.index + 1}
            {row.remark ? ` (${row.remark})` : ""}:{" "}
            {row.error || "Invalid format"}
          </li>
        ))}
        {invalidRows.length > 5 && <li>…and {invalidRows.length - 5} more</li>}
      </ul>
    </div>
  )
}

function JsonInputStatusAlerts({
  isReadingFile,
  fileError,
  parseError,
}: {
  isReadingFile: boolean
  fileError: string
  parseError?: string | null
}) {
  return (
    <>
      {isReadingFile && (
        <p role="status" className="text-xs text-muted-foreground">
          Reading JSON file…
        </p>
      )}

      {fileError && (
        <Alert variant="destructive">
          <AlertCircleIcon className="size-4" />
          <AlertDescription>{fileError}</AlertDescription>
        </Alert>
      )}

      {parseError && (
        <Alert variant="destructive">
          <AlertCircleIcon className="size-4" />
          <AlertTitle>Could not parse JSON</AlertTitle>
          <AlertDescription>{parseError}</AlertDescription>
        </Alert>
      )}
    </>
  )
}

function JsonPasteSection({
  rawJson,
  hasContent,
  pasteError,
  invalidRows,
  onPasteFromClipboard,
  onClear,
  onRawJsonChange,
}: {
  rawJson: string
  hasContent: boolean
  pasteError: string
  invalidRows: ReadonlyArray<ParsedManualImportRow>
  onPasteFromClipboard: () => void
  onClear: () => void
  onRawJsonChange: (nextJson: string) => void
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor="json-paste-input">Or paste output directly</Label>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onPasteFromClipboard}
            className="text-muted-foreground hover:text-foreground"
          >
            <ClipboardPasteIcon
              className="mr-1 size-3.5"
              aria-hidden="true"
            />
            Paste from clipboard
          </Button>
          {hasContent && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={onClear}
              className="text-muted-foreground hover:text-foreground"
            >
              <XIcon className="mr-1 size-3.5" aria-hidden="true" />
              Clear
            </Button>
          )}
        </div>
      </div>
      {pasteError && (
        <p role="alert" className="text-xs text-destructive">
          {pasteError}
        </p>
      )}
      <InvalidRowsBanner invalidRows={invalidRows} />
      <Textarea
        id="json-paste-input"
        rows={10}
        className="font-mono text-xs"
        placeholder='{"transactions": [...]}'
        value={rawJson}
        onChange={(e) => onRawJsonChange(e.target.value)}
      />
    </div>
  )
}

function useImportJsonStore() {
  return useManualImportStore(
    useShallow((s) => ({
      rawJson: s.rawJson,
      uploadedFileName: s.uploadedFileName,
      isReadingFile: s.isReadingFile,
      fileError: s.fileError,
      validation: s.validation,
      updateRawJson: s.updateRawJson,
      clearJson: s.clearJson,
      setStep: s.setStep,
      validateAndPreview: s.validateAndPreview,
      startFileRead: s.startFileRead,
      failFileRead: s.failFileRead,
      finishFileRead: s.finishFileRead,
    }))
  )
}

function ImportJsonHeader({
  selectedAccount,
}: {
  selectedAccount?: { name: string; type: string; currency: string }
}) {
  return (
    <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
      <div>
        <CardTitle className="flex items-center gap-2 text-base">
          <FileUpIcon className="size-4 text-muted-foreground" />
          Upload or paste extracted transactions
        </CardTitle>
        <CardDescription>
          Drop or browse for the <code>.json</code> file from your AI chat
          (auto-advances to preview), or paste the output below.
        </CardDescription>
      </div>
      {selectedAccount && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span>Importing to</span>
          <Badge className={getAccountTypeBadgeClass(selectedAccount.type)}>
            {selectedAccount.name} ({selectedAccount.currency})
          </Badge>
        </div>
      )}
    </CardHeader>
  )
}

export function ImportJsonInput({
  selectedAccount,
  validationContext,
  hasReceipt = false,
  onResetImport,
}: {
  selectedAccount?: { name: string; type: string; currency: string }
  validationContext: ManualImportParseContext | null
  hasReceipt?: boolean
  onResetImport: () => void
}) {
  const store = useImportJsonStore()
  const currentContext = useRef(validationContext)
  useLayoutEffect(() => {
    currentContext.current = validationContext
  }, [validationContext])

  const [pasteError, setPasteError] = useState("")

  const { currentResult, canPreview, canValidate } = deriveValidationState({
    validation: store.validation,
    validationContext,
    isReadingFile: store.isReadingFile,
    rawJson: store.rawJson,
  })
  const invalidRows = useMemo(
    () => (currentResult?.rows ?? []).filter((r) => !r.valid),
    [currentResult]
  )
  const previewCount = canPreview ? currentResult?.rows.length : undefined

  function handleRawJsonChange(nextJson: string) {
    store.updateRawJson(nextJson)
    onResetImport()
  }

  async function readJsonFile(file: File) {
    const revision = store.startFileRead(file.name)
    let content: string
    try {
      content = await file.text()
    } catch {
      store.failFileRead(
        revision,
        "Could not read the JSON file. Select it again to retry."
      )
      return
    }
    if (store.finishFileRead(revision, content, currentContext.current)) {
      onResetImport()
    }
  }

  async function handlePasteFromClipboard() {
    setPasteError("")
    try {
      const text = await navigator.clipboard.readText()
      if (!text.trim()) {
        setPasteError("Your clipboard is empty.")
        return
      }
      handleRawJsonChange(text)
    } catch {
      setPasteError(
        "Could not read from clipboard. Paste directly into the box below."
      )
    }
  }

  return (
    <Card>
      <ImportJsonHeader selectedAccount={selectedAccount} />
      <CardContent className="space-y-4">
        <JsonFileDropzone
          uploadedFileName={store.uploadedFileName}
          onSelectFile={(file) => {
            void readJsonFile(file)
          }}
        />

        <JsonPasteSection
          rawJson={store.rawJson}
          hasContent={Boolean(store.rawJson.trim() || store.uploadedFileName)}
          pasteError={pasteError}
          invalidRows={invalidRows}
          onPasteFromClipboard={handlePasteFromClipboard}
          onClear={() => {
            store.clearJson()
            onResetImport()
          }}
          onRawJsonChange={handleRawJsonChange}
        />

        <JsonInputStatusAlerts
          isReadingFile={store.isReadingFile}
          fileError={store.fileError}
          parseError={currentResult?.error}
        />
      </CardContent>
      <CardFooter className="flex items-center justify-between border-t pt-4">
        <Button
          type="button"
          variant="outline"
          onClick={() => store.setStep(1)}
        >
          <ArrowLeftIcon className="mr-1.5 size-4" />
          Back
        </Button>
        <Button
          type="button"
          disabled={!canValidate}
          onClick={() =>
            openOrValidatePreview({
              hasReceipt,
              canPreview,
              currentResult,
              rawJson: store.rawJson,
              validationContext,
              setStep: store.setStep,
              validateAndPreview: store.validateAndPreview,
            })
          }
        >
          Next: Preview {previewCount === undefined ? "" : `(${previewCount})`}
          <ArrowRightIcon className="ml-1.5 size-4" />
        </Button>
      </CardFooter>
    </Card>
  )
}
