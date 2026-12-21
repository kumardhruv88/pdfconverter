import { afterEach, expect, it, vi } from 'vitest'

vi.mock('./site', () => ({ site: { apiUrl: 'https://api.example/api/v1' } }))

import { fromHash, openRelay, seal, sendPicture, toHash, unseal } from './relay'

const KEY = btoa(String.fromCharCode(...Array(16).keys())).replace(/=+$/, '') // bytes 0 to 15, not a secret
afterEach(() => vi.unstubAllGlobals())

it('only the key opens a sealed picture', async () => {
  const secret = new TextEncoder().encode('my passport')
  const sealed = await seal(secret, KEY)
  expect(new TextDecoder().decode(sealed)).not.toContain('passport')
  expect(await unseal(sealed, KEY)).toEqual(secret)
  await expect(unseal(sealed, 'BAECAwQFBgcICQoLDA0ODw')).rejects.toThrow()
  sealed[20]! ^= 1
  await expect(unseal(sealed, KEY)).rejects.toThrow() // changed on the way
})

it('reads its own link and refuses others', () => {
  const ticket = { id: 'abcdefgh1234', token: 'tok_en-1234', key: KEY }
  expect(fromHash(toHash(ticket))).toEqual(ticket)
  for (const bad of ['', '#', '#a.b.c', '#abcdefgh1234.tok_en-1234', '#../../x.abcdefgh.abcdefgh']) expect(fromHash(bad)).toBeNull()
})

it('carries a picture from phone to desktop without showing it, or the key, to the server', async () => {
  const seen: string[] = []
  let stored: Uint8Array | null = null
  const fetchMock = async (url: string, init: RequestInit) => {
    seen.push(url, init.method ?? 'GET', String(init.body ? new TextDecoder('latin1').decode(init.body as Uint8Array) : ''))
    if (url.endsWith('/sessions')) return Response.json({ id: 'session-1', add_token: 'add-token', read_token: 'read-token' }, { status: 201 })
    if (url.endsWith('/pages')) {
      stored = init.body as Uint8Array
      return Response.json({ page: 1 }, { status: 201 })
    }
    if (init.method === 'DELETE' || !stored) return new Response(null, { status: 204 })
    return new Response(stored as BodyInit, { headers: { 'X-Page-Number': '1' } })
  }
  vi.stubGlobal('fetch', vi.fn(fetchMock))

  const relay = await openRelay()
  const ticket = fromHash(relay.hash)!
  expect(await sendPicture(ticket, new Blob(['holiday photo']))).toBe(1)
  const got = await new Promise<string>((done) => {
    void relay.listen((bytes) => {
      relay.close()
      done(new TextDecoder().decode(bytes))
    })
  })
  expect(got).toBe('holiday photo')
  const traffic = seen.join('\n')
  expect(traffic).not.toContain(ticket.key)
  expect(traffic).not.toContain('holiday')
})
