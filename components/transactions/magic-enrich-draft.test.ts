import assert from "node:assert/strict"
import { test } from "node:test"
import { QueryClient } from "@tanstack/react-query"

import { resolveMagicDraft } from "./magic-enrich-draft"

test("resolveMagicDraft updates user-edited remarks and clears remarkUserEdited when changed", () => {
  const queryClient = new QueryClient()
  const { next, changed, message } = resolveMagicDraft(
    {
      remark: "My old custom title",
      remarkUserEdited: true,
      category: "Other",
      date: "2026-11-23",
      time: "12:00",
      note: "",
      selectedTagIds: [],
      draftTagNames: [],
    },
    {
      remark: "GoFood: Sate Khas Senayan",
      category: "Food",
      note: "Lunch order",
      occurred_at_utc: "2026-11-23T05:14:00Z",
      existing_tags: [],
      draft_tag_names: ["Weekend"],
    },
    queryClient,
    [],
    "Asia/Jakarta"
  )

  assert.equal(next.remark, "GoFood: Sate Khas Senayan")
  assert.equal(next.remarkUserEdited, false)
  assert.equal(changed.has("Remark"), true)
  assert.equal(changed.has("Category"), true)
  assert.equal(changed.has("Tags"), true)
  assert.ok(message.includes("Remark"))
})

test("resolveMagicDraft preserves remarkUserEdited when preview matches current remark", () => {
  const queryClient = new QueryClient()
  const { next, changed } = resolveMagicDraft(
    {
      remark: "  GoFood: Sate Khas Senayan ",
      remarkUserEdited: true,
      category: "Food",
      date: "2026-11-23",
      time: "12:14",
      note: "",
      selectedTagIds: [],
      draftTagNames: [],
    },
    {
      remark: "GoFood: Sate Khas Senayan",
      category: "Food",
      note: null,
      occurred_at_utc: null,
      existing_tags: [],
      draft_tag_names: [],
    },
    queryClient,
    [],
    "Asia/Jakarta"
  )

  assert.equal(next.remark, "GoFood: Sate Khas Senayan")
  assert.equal(next.remarkUserEdited, true)
  assert.equal(changed.has("Remark"), false)
})
