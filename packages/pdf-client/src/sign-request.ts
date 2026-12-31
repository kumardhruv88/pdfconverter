import type { Box } from './geometry'

/**
 * A request for signatures travels inside the PDF, as text in the document information. No account and
 * no server: people send the file on as they like. Free of pdf-lib, so the page can read it as well.
 */
export const REQUEST_KEY = 'QuireSignRequest'

export type PlaceKind = 'signature' | 'name' | 'date'
/** Page numbers start at 1; x, y, w and h are fractions of the displayed page. `signer` is a position in `signers`. */
export type Place = Box & { page: number; kind: PlaceKind; signer: number }
export type Signer = { name: string; signed?: boolean }
export type SignRequest = { v: 1; message: string; signers: Signer[]; places: Place[] }
/** One person's answer: who, and which places (positions in `places`) they filled. */
export type SignAnswer = { signer: number; filled: number[] }

export const MAX_SIGNERS = 10
export const MAX_NAME = 80
export const MAX_MESSAGE = 500
const MAX_PLACES = 200
const KINDS: unknown[] = ['signature', 'name', 'date']

type Loose = Record<string, unknown>
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v)
const isIndex = (v: unknown, below: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < below
const share = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 1

/** Reads a request out of a file. Files come from anywhere: whatever is not exactly right is no request. */
export function parseRequest(text: unknown): SignRequest | null {
  if (typeof text !== 'string' || text.length > 100_000) return null
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (!isObject(raw) || raw.v !== 1 || typeof raw.message !== 'string' || raw.message.length > MAX_MESSAGE) return null
  const { signers, places } = raw
  if (!Array.isArray(signers) || !signers.length || signers.length > MAX_SIGNERS) return null
  if (!Array.isArray(places) || !places.length || places.length > MAX_PLACES) return null
  const okSigner = (s: unknown) => isObject(s) && typeof s.name === 'string' && s.name.trim() !== '' && s.name.length <= MAX_NAME
  const okPlace = (p: unknown) =>
    isObject(p) && KINDS.includes(p.kind) && isIndex(p.signer, signers.length) && isIndex(p.page, 100_000) && p.page > 0 &&
    [p.x, p.y, p.w, p.h].every(share) && (p.w as number) > 0 && (p.h as number) > 0
  if (!signers.every(okSigner) || !places.every(okPlace)) return null
  // copy only what we know
  return {
    v: 1,
    message: raw.message,
    signers: signers.map((s: Loose) => (s.signed === true ? { name: s.name as string, signed: true } : { name: s.name as string })),
    places: places.map(({ page, kind, signer, x, y, w, h }: Loose) => ({ page, kind, signer, x, y, w, h }) as Place),
  }
}

/** Can it be sent? Different names, and a signature for each. */
export function isComplete({ signers, places }: Pick<SignRequest, 'signers' | 'places'>): boolean {
  const names = new Set(signers.map((s) => s.name.trim().toLowerCase()))
  return names.size === signers.length && !names.has('') && signers.every((_, i) => places.some((p) => p.signer === i && p.kind === 'signature'))
}

/** Names of the people who have not signed yet. */
export const waitingFor = (request: SignRequest): string[] => request.signers.filter((s) => !s.signed).map((s) => s.name)
