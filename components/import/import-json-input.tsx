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
import {
  useManualImportStore,
  type ManualImportParseContext,
} from "@/stores/manual-import-store"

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
  const rawJson = useManualImportStore((s) => s.rawJson)
  const uploadedFileName = useManualImportStore((s) => s.uploadedFileName)
  const isReadingFile = useManualImportStore((s) => s.isReadingFile)
  const fileError = useManualImportStore((s) => s.fileError)
  const validation = useManualImportStore((s) => s.validation)
  const updateRawJson = useManualImportStore((s) => s.updateRawJson)
  const clearJson = useManualImportStore((s) => s.clearJson)
  const setStep = useManualImportStore((s) => s.setStep)
  const validateAndPreview = useManualImportStore((s) => s.validateAndPreview)
  const startFileRead = useManualImportStore((s) => s.startFileRead)
  const failFileRead = useManualImportStore((s) => s.failFileRead)
  const finishFileRead = useManualImportStore((s) => s.finishFileRead)

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const currentContext = useRef(validationContext)
  useLayoutEffect(() => {
    currentContext.current = validationContext
  }, [validationContext])

  const [isDragging, setIsDragging] = useState(false)
  const [pasteError, setPasteError] = useState("")

  const currentResult =
    validation?.context === validationContext ? validation.result : null
  const canPreview = Boolean(
    !isReadingFile &&
    currentResult &&
    !currentResult.error &&
    currentResult.rows.length > 0
  )
  const canValidate = Boolean(
    !isReadingFile && validationContext && rawJson.trim()
  )
  const invalidRows = useMemo(
    () => (currentResult?.rows ?? []).filter((r) => !r.valid),
    [currentResult]
  )
  const parseError = currentResult?.error
  const previewCount = canPreview ? currentResult?.rows.length : undefined

  function handleRawJsonChange(nextJson: string) {
    updateRawJson(nextJson)
    onResetImport()
  }

  function handleClear() {
    clearJson()
    onResetImport()
  }

  function handleOpenPreview() {
    if (hasReceipt || canPreview) {
      setStep(3)
    } else if (!currentResult) {
      validateAndPreview(rawJson, validationContext)
    }
  }

  async function readJsonFile(file: File) {
    const revision = startFileRead(file.name)
    let content: string
    try {
      content = await file.text()
    } catch {
      failFileRead(
        revision,
        "Could not read the JSON file. Select it again to retry."
      )
      return
    }
    if (finishFileRead(revision, content, currentContext.current)) {
      onResetImport()
    }
  }

  async function handleFileUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    await readJsonFile(file)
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
    if (file) {
      void readJsonFile(file)
    }
  }

  const hasContent = Boolean(rawJson.trim() || uploadedFileName)

  return (
    <Card>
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
            <Badge
              className={
                selectedAccount.type === "credit_card"
                  ? "bg-credit text-credit-foreground"
                  : "bg-wallet text-wallet-foreground"
              }
            >
              {selectedAccount.name} ({selectedAccount.currency})
            </Badge>
          </div>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <span className="text-sm leading-none font-medium">
            Upload JSON file
          </span>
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

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor="json-paste-input">Or paste output directly</Label>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={handlePasteFromClipboard}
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
                  onClick={handleClear}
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
          {invalidRows.length > 0 && (
            <div className="rounded-2xl border border-warning-border bg-warning px-3.5 py-2.5 text-xs text-warning-foreground">
              <div className="flex items-center gap-1.5 font-medium">
                <AlertTriangleIcon
                  className="size-3.5 shrink-0"
                  aria-hidden="true"
                />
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
                {invalidRows.length > 5 && (
                  <li>…and {invalidRows.length - 5} more</li>
                )}
              </ul>
            </div>
          )}
          <Textarea
            id="json-paste-input"
            rows={10}
            className="font-mono text-xs"
            placeholder='{"transactions": [...]}'
            value={rawJson}
            onChange={(e) => handleRawJsonChange(e.target.value)}
          />
        </div>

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
      </CardContent>
      <CardFooter className="flex items-center justify-between border-t pt-4">
        <Button type="button" variant="outline" onClick={() => setStep(1)}>
          <ArrowLeftIcon className="mr-1.5 size-4" />
          Back
        </Button>
        <Button
          type="button"
          disabled={!canValidate}
          onClick={handleOpenPreview}
        >
          Next: Preview {previewCount === undefined ? "" : `(${previewCount})`}
          <ArrowRightIcon className="ml-1.5 size-4" />
        </Button>
      </CardFooter>
    </Card>
  )
}
