import { CheckIcon, SaveIcon } from "lucide-react"
import { IconTooltip } from "@/components/icon-tooltip"
import { Button } from "@/components/ui/button"
import { ButtonGroup } from "@/components/ui/button-group"
import { ReviewedIcon } from "./reviewed"

function getPrimarySaveLabel(saving: boolean, canAdvance: boolean): string {
  if (saving) return "Saving..."
  return canAdvance ? "Save changes & next" : "Save changes"
}

function SecondaryReviewActions({
  form,
  canAdvance,
  reviewed,
  saveDisabled,
  skipNativeValidation,
  onMarkReviewed,
}: {
  form?: string
  canAdvance: boolean
  reviewed: boolean
  saveDisabled: boolean
  skipNativeValidation: boolean
  onMarkReviewed: () => void
}) {
  if (reviewed && !canAdvance) return null

  return (
    <ButtonGroup>
      {!reviewed ? (
        <IconTooltip label="Mark reviewed">
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label="Mark reviewed"
            disabled={saveDisabled}
            onClick={onMarkReviewed}
          >
            <CheckIcon className="size-4" aria-hidden="true" />
          </Button>
        </IconTooltip>
      ) : null}
      {canAdvance ? (
        <IconTooltip label="Save changes">
          <Button
            type="submit"
            form={form}
            formNoValidate={skipNativeValidation}
            variant="outline"
            size="icon-sm"
            aria-label="Save changes"
            disabled={saveDisabled}
          >
            <SaveIcon className="size-4" aria-hidden="true" />
          </Button>
        </IconTooltip>
      ) : null}
    </ButtonGroup>
  )
}

export function InspectorReviewActions({
  form,
  canAdvance,
  reviewed,
  saveDisabled,
  onMarkReviewed,
  saving,
}: {
  form?: string
  canAdvance: boolean
  reviewed: boolean
  saveDisabled: boolean
  onMarkReviewed: () => void
  saving: boolean
}) {
  const skipNativeValidation = Boolean(form)
  return (
    <div className="flex items-center gap-2">
      {reviewed ? <ReviewedIcon /> : null}
      <SecondaryReviewActions
        form={form}
        canAdvance={canAdvance}
        reviewed={reviewed}
        saveDisabled={saveDisabled}
        skipNativeValidation={skipNativeValidation}
        onMarkReviewed={onMarkReviewed}
      />
      <Button
        type="submit"
        form={form}
        formNoValidate={skipNativeValidation}
        value={canAdvance ? "save-and-next" : undefined}
        size="sm"
        disabled={saveDisabled}
      >
        {getPrimarySaveLabel(saving, canAdvance)}
      </Button>
    </div>
  )
}
