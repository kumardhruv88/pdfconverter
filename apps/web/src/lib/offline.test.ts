import { expect, it } from 'vitest'
// @ts-expect-error a plain build script without types
import { script } from '../../scripts/offline.mjs'

const ORIGIN = 'https://quire.test'

/** Just enough of a service worker's world to run the script. */
function start(online: () => boolean) {
  const handlers: Record<string, (e: unknown) => void> = {}
  const stores = new Map<string, Map<string, string>>([['quire-old', new Map()], ['other-app', new Map()]])
  const fetched: string[] = []
  const path = (r: Request | string) => new URL(typeof r === 'string' ? r : r.url, ORIGIN).pathname
  const caches = {
    open: async (name: string) => {
      const store = stores.get(name) ?? new Map<string, string>()
      stores.set(name, store)
      return { addAll: async (rs: { url: string }[]) => rs.forEach((r) => store.set(path(r.url), `stored ${path(r.url)}`)) }
    },
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    match: async (p: string) => [...stores.values()].map((s) => s.get(p)).find(Boolean),
  }
  const fetch = async (r: Request) => {
    fetched.push(path(r))
    if (!online()) throw new TypeError('offline')
    return `network ${path(r)}`
  }
  const self = { addEventListener: (t: string, f: (e: unknown) => void) => (handlers[t] = f), location: { origin: ORIGIN }, clients: { claim: async () => {} } }
  class FakeRequest {
    constructor(public url: string) {}
  }
  new Function('self', 'caches', 'fetch', 'Request', script(['/', '/tools/merge/', '/_next/static/a.js'], 'new'))(self, caches, fetch, FakeRequest)
  const fire = async (type: string, extra: object = {}) => {
    let answer: unknown
    const keep = (p: unknown) => (answer = p)
    handlers[type]!({ waitUntil: keep, respondWith: keep, ...extra })
    return answer
  }
  const get = (url: string, method = 'GET') => fire('fetch', { request: { url: new URL(url, ORIGIN).href, method } })
  return { fire, get, stores, fetched }
}

it('serves the site offline and never touches the API', async () => {
  let online = true
  const sw = start(() => online)
  await sw.fire('install')
  await sw.fire('activate')
  expect([...sw.stores.keys()].sort()).toEqual(['other-app', 'quire-new'])

  expect(await sw.get('/tools/merge/')).toBe('network /tools/merge/') // the newest page while online
  online = false
  expect(await sw.get('/tools/merge/?x=1')).toBe('stored /tools/merge/')
  sw.fetched.length = 0
  expect(await sw.get('/_next/static/a.js')).toBe('stored /_next/static/a.js')
  expect(sw.fetched).toEqual([])

  expect(await sw.get('https://api.quire.test/api/v1/jobs/1')).toBeUndefined()
  expect(await sw.get('/tools/merge/', 'POST')).toBeUndefined()
})
