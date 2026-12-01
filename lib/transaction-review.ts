import type {
  PaginatedTransactionsResponse,
  TransactionListItem,
} from "./api/types.generated"

type ReviewRow = Pick<
  TransactionListItem,
  "id" | "occurred_at_utc" | "created_at_utc"
>
type ReviewPage = Pick<
  PaginatedTransactionsResponse,
  "page" | "pageSize" | "totalCount"
> & { items: ReviewRow[] }

export type ReviewDirection = "previous" | "next"

type ReviewNeighbor = { page: number; index: number; id?: string }

export type ReviewPosition = {
  page: number
  index: number
  row: ReviewRow
  previous: ReviewNeighbor | null
  next: ReviewNeighbor | null
}

export function getReviewPosition(
  { page, pageSize, totalCount, items }: ReviewPage,
  id: string
): ReviewPosition | null {
  const index = items.findIndex((row) => row.id === id)
  if (index < 0) return null

  const start = (page - 1) * pageSize
  function neighbor(offset: number): ReviewNeighbor | null {
    const rank = start + index + offset
    if (rank < 0 || rank >= totalCount) return null
    const targetPage = Math.floor(rank / pageSize) + 1
    return {
      page: targetPage,
      index: rank % pageSize,
      id: targetPage === page ? items[index + offset]?.id : undefined,
    }
  }

  return {
    page,
    index,
    row: items[index],
    previous: neighbor(-1),
    next: neighbor(1),
  }
}

const reviewOrder = ["occurred_at_utc", "created_at_utc", "id"] as const

function compareReviewRows(a: ReviewRow, b: ReviewRow) {
  for (const field of reviewOrder) {
    if (a[field] !== b[field]) return a[field] > b[field] ? -1 : 1
  }
  return 0
}

async function resolveReviewNeighbor(
  position: ReviewPosition,
  direction: ReviewDirection,
  loadPage: (page: number) => Promise<ReviewPage>,
  allowOrderFallback = false
): Promise<ReviewPosition | null> {
  const target = position[direction]
  if (!target) return null

  const page = await loadPage(target.page)
  if (!target.id && !allowOrderFallback) {
    const row = page.items[target.index]
    return row &&
      compareReviewRows(row, position.row) * (direction === "next" ? 1 : -1) > 0
      ? getReviewPosition(page, row.id)
      : null
  }

  if (target.id) {
    const destination = getReviewPosition(page, target.id)
    if (destination) return destination
  }

  // A save can shift an unchanged neighbor by at most one row.
  const adjacentPage =
    target.index === 0 && target.page > 1
      ? target.page - 1
      : target.index === page.pageSize - 1 &&
          target.page * page.pageSize < page.totalCount
        ? target.page + 1
        : null
  const adjacent = adjacentPage ? await loadPage(adjacentPage) : null
  if (target.id) return adjacent && getReviewPosition(adjacent, target.id)

  const searchPages = [page, ...(adjacent ? [adjacent] : [])].sort((a, b) =>
    direction === "next" ? a.page - b.page : b.page - a.page
  )
  for (const candidate of searchPages) {
    const isNeighbor = (row: ReviewRow) =>
      row.id !== position.row.id &&
      compareReviewRows(row, position.row) * (direction === "next" ? 1 : -1) > 0
    const row =
      direction === "next"
        ? candidate.items.find(isNeighbor)
        : candidate.items.findLast(isNeighbor)
    if (row) return getReviewPosition(candidate, row.id)
  }
  return null
}


export type ReviewPageLoader = (page: number) => Promise<ReviewPage>

export async function locateTransactionInLedger(
  id: string,
  targetRow: ReviewRow | undefined,
  loadPage: ReviewPageLoader,
  isCancelled: () => boolean = () => false
): Promise<ReviewPosition | null> {
  const firstPage = await loadPage(1)
  if (isCancelled()) return null
  const foundFirst = getReviewPosition(firstPage, id)
  if (foundFirst) return foundFirst

  const totalPages = Math.ceil(firstPage.totalCount / firstPage.pageSize)
  if (totalPages <= 1) return null

  if (!targetRow) {
    for (let pageNumber = 2; pageNumber <= totalPages; pageNumber += 1) {
      if (isCancelled()) return null
      const result = await loadPage(pageNumber)
      if (isCancelled()) return null
      const found = getReviewPosition(result, id)
      if (found) return found
    }
    return null
  }

  let low = 2
  let high = totalPages
  while (low <= high && !isCancelled()) {
    const mid = Math.floor((low + high) / 2)
    const result = await loadPage(mid)
    if (isCancelled()) return null
    const found = getReviewPosition(result, id)
    if (found) return found

    const firstItem = result.items[0]
    const lastItem = result.items[result.items.length - 1]
    if (!firstItem || !lastItem) return null

    if (compareReviewRows(targetRow, firstItem) < 0) {
      high = mid - 1
    } else if (compareReviewRows(targetRow, lastItem) > 0) {
      low = mid + 1
    } else {
      return null
    }
  }
  return null
}

export function resolveEffectiveReviewPosition({
  scopeMatches,
  heldPosition,
  livePosition,
  resolvedPosition,
  initialPosition,
}: {
  scopeMatches: boolean
  heldPosition: ReviewPosition | null
  livePosition: ReviewPosition | null
  resolvedPosition: ReviewPosition | null
  initialPosition: ReviewPosition | null
}): ReviewPosition | null {
  if (!scopeMatches) return null
  const stillInPlace = Boolean(
    livePosition &&
      heldPosition &&
      livePosition.page === heldPosition.page &&
      livePosition.index === heldPosition.index &&
      livePosition.row.occurred_at_utc === heldPosition.row.occurred_at_utc
  )
  return (
    (stillInPlace ? livePosition : heldPosition) ??
    livePosition ??
    resolvedPosition ??
    initialPosition
  )
}

export type ReviewActionInput =
  | { direction: ReviewDirection; write?: never }
  | { direction?: "next"; write: () => Promise<unknown> }

export type ReviewActionResult =
  | { kind: "noop" }
  | { kind: "move"; destination: ReviewPosition }
  | { kind: "saved"; savedPosition: ReviewPosition }
  | {
      kind: "saved_and_move"
      savedPosition: ReviewPosition
      destination: ReviewPosition
    }
  | { kind: "saved_with_error"; savedPosition: ReviewPosition; error: string }
  | { kind: "error"; error: string }

export async function executeReviewAction({
  action,
  position,
  heldPosition,
  livePosition,
  currentPage,
  loadPage,
  isCurrent,
}: {
  action: ReviewActionInput
  position: ReviewPosition | null
  heldPosition: ReviewPosition | null
  livePosition: ReviewPosition | null
  currentPage: ReviewPage | undefined
  loadPage: ReviewPageLoader
  isCurrent: () => boolean
}): Promise<ReviewActionResult> {
  try {
    if (!action.write) {
      if (!position) return { kind: "noop" }
      const target = position[action.direction]
      if (!target) return { kind: "noop" }
      const destination = await resolveReviewNeighbor(
        position,
        action.direction,
        !heldPosition &&
          livePosition &&
          currentPage &&
          target.page === currentPage.page
          ? async () => currentPage
          : loadPage,
        Boolean(heldPosition)
      )
      if (!destination) {
        return {
          kind: "error",
          error: "The neighboring transaction is no longer in this list.",
        }
      }
      return { kind: "move", destination }
    }

    let captured = position
    if (action.direction && !captured?.next?.id) {
      const next =
        captured &&
        (await resolveReviewNeighbor(
          captured,
          "next",
          loadPage,
          Boolean(heldPosition)
        ))
      if (!captured || !next) {
        return {
          kind: "error",
          error: "The next transaction could not be loaded.",
        }
      }
      captured = {
        ...captured,
        next: { page: next.page, index: next.index, id: next.row.id },
      }
    }

    if (!isCurrent()) return { kind: "noop" }
    try {
      await action.write()
    } catch {
      // The form owns validation and mutation errors.
      return { kind: "noop" }
    }
    if (!isCurrent() || !captured) return { kind: "noop" }

    if (!action.direction) {
      return { kind: "saved", savedPosition: captured }
    }

    try {
      const destination = await resolveReviewNeighbor(
        captured,
        action.direction,
        loadPage,
        true
      )
      if (destination) {
        return { kind: "saved_and_move", savedPosition: captured, destination }
      }
    } catch {
      // Fall through so the saved position and retry prompt are preserved.
    }
    return {
      kind: "saved_with_error",
      savedPosition: captured,
      error:
        "Transaction updated. Could not open the next transaction. Choose Next to try again.",
    }
  } catch (cause) {
    return {
      kind: "error",
      error:
        cause instanceof Error
          ? cause.message
          : "Could not move to another transaction.",
    }
  }
}
