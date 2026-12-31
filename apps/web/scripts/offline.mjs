// Runs after `next build`: writes out/sw.js, which keeps the whole site (about 3 MB compressed) for offline use.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

/** Runs in the service worker. FILES and CACHE are written above it. */
function worker(FILES, CACHE) {
  self.addEventListener('install', (e) => {
    // built files have their hash in the name; pages do not, so ask the server for the current ones
    const wanted = FILES.map((f) => new Request(f, { cache: f.startsWith('/_next/static/') ? 'default' : 'reload' }))
    e.waitUntil(caches.open(CACHE).then((c) => c.addAll(wanted)))
  })

  self.addEventListener('activate', (e) => {
    // runs once no tab uses the previous version any more
    e.waitUntil(
      caches
        .keys()
        .then((names) => Promise.all(names.filter((n) => n.startsWith('quire-') && n !== CACHE).map((n) => caches.delete(n))))
        .then(() => self.clients.claim()),
    )
  })

  self.addEventListener('fetch', (e) => {
    const { request } = e
    const url = new URL(request.url)
    // the API lives on another origin: documents and results are never stored
    if (request.method !== 'GET' || url.origin !== self.location.origin) return
    const stored = () => caches.match(url.pathname, { ignoreSearch: true })
    if (url.pathname.startsWith('/_next/static/')) {
      e.respondWith(stored().then((hit) => hit ?? fetch(request)))
      return
    }
    if (/^\/(pdfjs\/cmaps|vision)\//.test(url.pathname)) {
      // files that few people need, many or big: keep each one after its first use
      e.respondWith(
        stored().then(async (hit) => {
          if (hit) return hit
          const answer = await fetch(request)
          if (answer.ok) await (await caches.open(CACHE)).put(url.pathname, answer.clone())
          return answer
        }),
      )
      return
    }
    if (!FILES.includes(url.pathname)) return
    e.respondWith(fetch(request).catch(async () => (await stored()) ?? Response.error())) // newest page first
  })
}

export const script = (files, version) => `(${worker})(${JSON.stringify(files)}, ${JSON.stringify(`quire-${version}`)})\n`

export function siteFiles(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => '/' + join(f.parentPath, f.name).slice(dir.length + 1).replaceAll('\\', '/'))
    .filter((f) => !/^\/(404|_not-found|sw\.js|pdfjs\/cmaps|vision|pdfjs\/.*LICENSE)/.test(f) && !f.endsWith('.map'))
    .map((f) => f.replace(/\/index\.html$/, '/'))
    .sort()
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = 'out'
  if (!existsSync(join(dir, 'index.html'))) throw new Error('run next build first')
  const files = siteFiles(dir)
  const hash = createHash('sha256')
  for (const f of files) hash.update(f).update(readFileSync(join(dir, f.endsWith('/') ? `${f}index.html` : f)))
  writeFileSync(join(dir, 'sw.js'), script(files, hash.digest('hex').slice(0, 12)))
  console.log(`Offline copy: ${files.length} files`)
}
