import assert from "node:assert/strict"
import { test } from "node:test"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

import type { useTransactionReview } from "@/hooks/use-transaction-review"
import {
  transactionInspectorQuery,
  type TransactionInspectorScope,
} from "@/lib/api/transaction-inspector"
import type { TransactionInspectorView } from "@/lib/api/types.generated"
import { renderInDom } from "./dom-test-utils"

const params = {
  month: "2026-12",
} as NonNullable<Parameters<typeof useTransactionReview>[0]["params"]>
const inspectorScope: TransactionInspectorScope = {
  month: "2026-12",
  category: undefined,
  tag: undefined,
  accountId: undefined,
  kind: undefined,
  sourceType: undefined,
  destinationAccountType: undefined,
  search: undefined,
  sort: undefined,
  unreviewedOnly: undefined,
}
const scope = "scope"

function inspectorData(
  id: string,
  neighbors: { previous_id?: string | null; next_id?: string | null } = {}
) {
  return {
    transaction: { id },
    neighbors,
  } as TransactionInspectorView
}

async function renderReview(t: Parameters<typeof renderInDom>[0]) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  })
  const keyFor = (id: string) =>
    transactionInspectorQuery(id, inspectorScope).queryKey
  client.setQueryData(
    keyFor("tx-1"),
    inspectorData("tx-1", { next_id: "tx-2" })
  )
  client.setQueryData(
    keyFor("tx-2"),
    inspectorData("tx-2", { previous_id: "tx-1" })
  )
  let review: ReturnType<typeof useTransactionReview> | undefined
  const rendered = await renderInDom(
    t,
    async () => {
      const { useTransactionReview } =
        await import("@/hooks/use-transaction-review")
      function Probe() {
        review = useTransactionReview({ params, scope })
        return (
          <span>
            {review.transactionId ?? "closed"}:{review.initialTab}
          </span>
        )
      }
      return (
        <QueryClientProvider client={client}>
          <Probe />
        </QueryClientProvider>
      )
    },
    { cleanup: () => client.clear() }
  )
  return {
    ...rendered,
    getReview: () => {
      assert.ok(review)
      return review
    },
  }
}

test("review opens on Note when requested and clears the tab intent on close", async (t) => {
  const { getReview, flushSync, container } = await renderReview(t)

  flushSync(() => getReview().open("tx-1", "note"))
  assert.equal(getReview().transactionId, "tx-1")
  assert.equal(getReview().initialTab, "note")
  assert.equal(container.textContent, "tx-1:note")

  flushSync(() => getReview().close())
  assert.equal(getReview().transactionId, null)
  assert.equal(getReview().initialTab, "details")
  assert.equal(container.textContent, "closed:details")
})

test("review defaults to Details and navigation drops a prior Note request", async (t) => {
  const { getReview, flushSync, container } = await renderReview(t)

  flushSync(() => getReview().open("tx-1", "note"))
  assert.equal(getReview().initialTab, "note")

  flushSync(() => getReview().close())
  flushSync(() => getReview().open("tx-1"))
  assert.equal(getReview().initialTab, "details")
  assert.equal(container.textContent, "tx-1:details")

  flushSync(() => getReview().open("tx-1", "note"))
  await Promise.resolve()
  assert.equal(getReview().next, true)
  flushSync(() => {
    void getReview().navigate("next")
  })
  assert.equal(getReview().transactionId, "tx-2")
  assert.equal(getReview().initialTab, "details")
  assert.equal(container.textContent, "tx-2:details")
})

test("save-and-advance after a Note request opens the next transaction on Details", async (t) => {
  const { getReview, flushSync } = await renderReview(t)

  flushSync(() => getReview().open("tx-1", "note"))
  await Promise.resolve()
  assert.equal(getReview().initialTab, "note")
  assert.equal(getReview().next, true)

  let writePromise: Promise<void> | undefined
  flushSync(() => {
    writePromise = getReview().write(async () => {}, true)
  })
  await writePromise
  await new Promise((resolve) => setTimeout(resolve, 0))
  flushSync(() => {})
  assert.equal(getReview().transactionId, "tx-2")
  assert.equal(getReview().initialTab, "details")
})
