import type { z } from 'zod'

import { env } from './env'

export class ApiError extends Error {
  readonly status: number
  /** Parsed error body, for callers that need structured details. */
  readonly body: unknown
  constructor(status: number, message: string, body?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.body = body
  }
}

let onUnauthorized: (() => void) | null = null
/** Register a handler for 401 responses (e.g. redirect to login). */
export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorized = handler
}

const API_BASE_URL = env.VITE_API_BASE_URL
const DEFAULT_TIMEOUT_MS = 30_000

/**
 * fetch wrapper that validates the response body with a Zod schema.
 * - Sends same-origin credentials (session cookie pattern). For bearer
 *   tokens, add the Authorization header here from the auth provider.
 * - Aborts on timeout and honors the caller's signal (TanStack Query
 *   passes one for cancellation).
 * - Throws ApiError (with the server's message when provided) for
 *   non-2xx responses; 401 also invokes the unauthorized handler.
 * - Empty bodies (e.g. 204) are passed to the schema as undefined.
 */
export async function apiFetch<T>(
  path: string,
  schema: z.ZodType<T>,
  init?: RequestInit,
): Promise<T> {
  const timeout = AbortSignal.timeout(DEFAULT_TIMEOUT_MS)
  const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout
  const response = await fetch(`${API_BASE_URL}${path}`, {
    credentials: 'same-origin',
    ...init,
    signal,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  if (!response.ok) {
    let message = `Request failed: ${response.status}`
    let body: unknown
    try {
      body = await response.json()
      if (body && typeof body === 'object' && 'message' in body && typeof body.message === 'string') {
        message = body.message
      }
    } catch {
      // Non-JSON error body: keep the generic message.
    }
    if (response.status === 401) onUnauthorized?.()
    throw new ApiError(response.status, message, body)
  }
  const text = await response.text()
  const data: unknown = text ? JSON.parse(text) : undefined
  return schema.parse(data)
}
