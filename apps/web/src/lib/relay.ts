import { JobError } from './jobs'
import { site } from './site'

/**
 * Phone -> desktop, through the Quire server. Pictures are encrypted on the phone with a key that only
 * travels inside the QR code (after the #, which browsers never send), so the server can't see them.
 */

const b64 = {
  encode: (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  decode: (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)),
}

const importKey = async (raw: Uint8Array, use: KeyUsage) => {
  // browsers only offer encryption on https pages and localhost
  if (!crypto.subtle) throw new JobError('NEEDS_HTTPS')
  return crypto.subtle.importKey('raw', raw as BufferSource, 'AES-GCM', false, [use])
}

export async function seal(bytes: Uint8Array, key: string): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await importKey(b64.decode(key), 'encrypt'), bytes as BufferSource)
  const out = new Uint8Array(12 + body.byteLength)
  out.set(iv)
  out.set(new Uint8Array(body), 12)
  return out
}

export async function unseal(bytes: Uint8Array, key: string): Promise<Uint8Array> {
  const iv = bytes.slice(0, 12)
  const body = bytes.slice(12)
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await importKey(b64.decode(key), 'decrypt'), body))
}

/** What the QR code says after the #. */
export type Ticket = { id: string; token: string; key: string }
export const toHash = (t: Ticket) => `#${t.id}.${t.token}.${t.key}`
export function fromHash(hash: string): Ticket | null {
  const [id, token, key, more] = hash.replace(/^#/, '').split('.')
  const fine = (s?: string) => Boolean(s && /^[\w-]{8,64}$/.test(s))
  return fine(id) && fine(token) && fine(key) && more === undefined ? { id: id!, token: token!, key: key! } : null
}

async function call(path: string, token: string | null, init: RequestInit = {}): Promise<Response> {
  let res: Response
  try {
    res = await fetch(`${site.apiUrl}/scan/sessions${path}`, { ...init, headers: token ? { 'X-Scan-Token': token } : {} })
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    throw new JobError('CONNECTION_LOST')
  }
  if (!res.ok) throw new JobError((await res.json().catch(() => null))?.error?.code ?? 'ENGINE_FAILED')
  return res
}

/** Desktop: makes the session. The key never leaves this browser except on the screen. */
export async function openRelay() {
  const made = (await (await call('', null, { method: 'POST' })).json()) as { id: string; add_token: string; read_token: string }
  const key = b64.encode(crypto.getRandomValues(new Uint8Array(16)))
  const stop = new AbortController()
  return {
    hash: toHash({ id: made.id, token: made.add_token, key }),
    /** Calls back for each picture until closed. Throws when the session is over or the server is gone. */
    async listen(onPicture: (bytes: Uint8Array, number: number) => void) {
      let after = 0
      let misses = 0
      while (!stop.signal.aborted) {
        let sealed: ArrayBuffer
        let number: number
        try {
          const res = await call(`/${made.id}/next?after=${after}`, made.read_token, { signal: stop.signal })
          sealed = await res.arrayBuffer().catch(() => {
            throw new JobError('CONNECTION_LOST') // cut off halfway
          })
          misses = 0
          if (res.status === 204) continue
          number = Number(res.headers.get('X-Page-Number'))
        } catch (e) {
          if (stop.signal.aborted) return
          // a dropped long poll is normal on flaky networks: try again before giving up
          if ((e as JobError).code !== 'CONNECTION_LOST' || ++misses > 5) throw e
          await new Promise((r) => setTimeout(r, 1000 * misses))
          continue
        }
        const bytes = await unseal(new Uint8Array(sealed), key)
        if (stop.signal.aborted) return
        after = number
        onPicture(bytes, number)
      }
    },
    close() {
      stop.abort()
      void call(`/${made.id}`, made.read_token, { method: 'DELETE' }).catch(() => {})
    },
  }
}
export type Relay = Awaited<ReturnType<typeof openRelay>>

/** Phone: sends one picture. */
export async function sendPicture(ticket: Ticket, picture: Blob): Promise<number> {
  const body = await seal(new Uint8Array(await picture.arrayBuffer()), ticket.key)
  const res = await call(`/${ticket.id}/pages`, ticket.token, { method: 'POST', body: body as BodyInit })
  return ((await res.json()) as { page: number }).page
}
