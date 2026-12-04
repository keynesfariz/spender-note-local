export function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error) {
    const message = err.message.trim()
    return message.length > 0 ? message : fallback
  }
  if (typeof err === "string") {
    const message = err.trim()
    return message.length > 0 ? message : fallback
  }
  return fallback
}
