import type { LocalizedText } from '../patch-types.ts'

export interface PatchStatus {
  id: string
  title: LocalizedText
  description: LocalizedText
  dsh: string
  targets: readonly string[]
  installed: boolean
  readOnlyReason?: 'asar'
}

export type PanelErrorKind =
  | 'stale-host'
  | 'asar-read-only'
  | 'hash-mismatch'
  | 'version-mismatch'
  | 'conflict'
  | 'unauthorized'
  | 'unreachable'
  | 'unknown'

export interface PanelError {
  kind: PanelErrorKind
  detail: string
  status?: number
}

interface ErrorPayload {
  error?: unknown
  code?: unknown
}

function parseBody(text: string): ErrorPayload | undefined {
  try {
    const parsed: unknown = JSON.parse(text)
    if (typeof parsed === 'object' && parsed !== null) return parsed as ErrorPayload
  } catch {}
  return undefined
}

export function classifyHttpError(status: number, bodyText: string): PanelError {
  const payload = parseBody(bodyText)
  const serverMessage = typeof payload?.error === 'string' && payload.error.length > 0 ? payload.error : undefined
  const code = typeof payload?.code === 'string' ? payload.code : undefined
  const detail = serverMessage ?? bodyText.trim()
  if (code === 'asar-read-only') return { kind: 'asar-read-only', detail, status }
  if (status === 401 || status === 403 || status === 503) return { kind: 'unauthorized', detail, status }
  // A running host started before a new bundle build still serves the old route table:
  // its webServer rejects POST with an empty-body 405 (or 404 for /api routes it never owned).
  if (status === 405) return { kind: 'stale-host', detail: detail || `HTTP 405 (Allow: GET, HEAD)`, status }
  if (detail.includes('hash mismatch')) return { kind: 'hash-mismatch', detail, status }
  if (detail.includes('version mismatch')) return { kind: 'version-mismatch', detail, status }
  if (detail.includes('conflicts with') || detail.includes('overlapping')) {
    return { kind: 'conflict', detail, status }
  }
  return { kind: 'unknown', detail: detail || `HTTP ${status}`, status }
}

export async function fetchPanelJson<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...init })
  } catch (cause) {
    throw {
      kind: 'unreachable',
      detail: cause instanceof Error ? cause.message : String(cause),
    } satisfies PanelError
  }
  const text = await response.text()
  if (!response.ok) throw classifyHttpError(response.status, text)
  try {
    return JSON.parse(text) as T
  } catch {
    throw {
      kind: 'unknown',
      detail: text.slice(0, 500) || 'invalid JSON response',
      status: response.status,
    } satisfies PanelError
  }
}

export function asPanelError(cause: unknown): PanelError {
  if (typeof cause === 'object' && cause !== null && 'kind' in cause && 'detail' in cause) {
    const candidate = cause as { kind: string; detail: string; status?: number }
    return {
      kind: candidate.kind as PanelErrorKind,
      detail: String(candidate.detail),
      ...(candidate.status === undefined ? {} : { status: candidate.status }),
    }
  }
  return { kind: 'unknown', detail: cause instanceof Error ? cause.message : String(cause) }
}
