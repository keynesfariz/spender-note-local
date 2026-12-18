import { useQueryClient } from "@tanstack/react-query"
import {
  useCallback,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react"

export type EditorFocus = {
  trigger: HTMLButtonElement | null
  fallback: RefObject<HTMLButtonElement | null>
}

export function finalFocusFor(focus: EditorFocus): HTMLButtonElement | null {
  return focus.trigger?.isConnected ? focus.trigger : focus.fallback.current
}

export function usePendingGuardedClose(
  isPending: boolean,
  setOpen: Dispatch<SetStateAction<boolean>>
): (nextOpen: boolean) => void {
  return useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen && isPending) return
      setOpen(nextOpen)
    },
    [isPending, setOpen]
  )
}

export function useTaxonomyInvalidation(key: "categories" | "tags") {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: [key] }),
      queryClient.invalidateQueries({ queryKey: ["transactions"] }),
      queryClient.invalidateQueries({ queryKey: ["spending"] }),
    ])
}
