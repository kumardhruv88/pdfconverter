/** Word-level comparison of two documents. Pure code, no browser needed. */

export type Token = { word: string; page: number }
export type Change = { kind: 'same' | 'removed' | 'added'; text: string; pageA?: number; pageB?: number }

export const tokenize = (pages: string[]): Token[] =>
  pages.flatMap((text, i) => (text.match(/\S+/g) ?? []).map((word) => ({ word, page: i + 1 })))

type Op = { kind: Change['kind']; a: number; b: number }

/** Myers' shortest edit script. Null when the texts differ by more than `limit` words. */
function myers(a: Token[], b: Token[], limit: number): Op[] | null {
  const [n, m] = [a.length, b.length]
  const max = Math.min(n + m, limit)
  const v = new Int32Array(2 * max + 3)
  const trace: Int32Array[] = []
  const at = max + 1
  for (let d = 0; d <= max; d++) {
    trace.push(v.slice(at - d - 1, at + d + 2)) // only the part this round can read
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[at + k - 1]! < v[at + k + 1]!) ? v[at + k + 1]! : v[at + k - 1]! + 1
      let y = x - k
      while (x < n && y < m && a[x]!.word === b[y]!.word) {
        x++
        y++
      }
      v[at + k] = x
      if (x >= n && y >= m) return backtrack(trace, d, n, m)
    }
  }
  return null
}

function backtrack(trace: Int32Array[], rounds: number, n: number, m: number): Op[] {
  const ops: Op[] = []
  let [x, y] = [n, m]
  for (let d = rounds; d >= 0; d--) {
    const t = trace[d]!
    const get = (k: number) => t[k + d + 1]!
    const k = x - y
    const prev = k === -d || (k !== d && get(k - 1) < get(k + 1)) ? k + 1 : k - 1
    const px = d === 0 ? 0 : get(prev)
    const py = d === 0 ? 0 : px - prev
    while (x > px && y > py) ops.push({ kind: 'same', a: --x, b: --y })
    if (d === 0) break
    if (x > px) ops.push({ kind: 'removed', a: --x, b: y })
    else ops.push({ kind: 'added', a: x, b: --y })
  }
  return ops.reverse()
}

function diffTokens(a: Token[], b: Token[], limit: number): Op[] | null {
  let start = 0
  while (start < a.length && start < b.length && a[start]!.word === b[start]!.word) start++
  let end = 0
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end]!.word === b[b.length - 1 - end]!.word) end++
  const middle = myers(a.slice(start, a.length - end), b.slice(start, b.length - end), limit)
  if (!middle) return null
  return [
    ...Array.from({ length: start }, (_, i): Op => ({ kind: 'same', a: i, b: i })),
    ...middle.map((o) => ({ ...o, a: o.a + start, b: o.b + start })),
    ...Array.from({ length: end }, (_, i): Op => ({ kind: 'same', a: a.length - end + i, b: b.length - end + i })),
  ]
}

const LIMIT = 3000

/**
 * Compares the whole text, so moved page breaks don't count as changes. Documents that differ too
 * much for that are compared page by page, and a page that is completely different is shown as such.
 */
export function compareText(pagesA: string[], pagesB: string[], limit = LIMIT): Change[] {
  const a = tokenize(pagesA)
  const b = tokenize(pagesB)
  const whole = diffTokens(a, b, limit)
  if (whole) return group(whole, a, b)
  const out: Change[] = []
  for (let p = 1; p <= Math.max(pagesA.length, pagesB.length); p++) {
    const pa = a.filter((t) => t.page === p)
    const pb = b.filter((t) => t.page === p)
    const ops = diffTokens(pa, pb, Math.min(limit, 1000)) ?? [
      ...pa.map((_, i): Op => ({ kind: 'removed', a: i, b: 0 })),
      ...pb.map((_, i): Op => ({ kind: 'added', a: 0, b: i })),
    ]
    out.push(...group(ops, pa, pb))
  }
  return out
}

function group(ops: Op[], a: Token[], b: Token[]): Change[] {
  const out: Change[] = []
  // inside one edited stretch, show everything removed first and then everything added
  const flush = (run: Op[]) => {
    for (const kind of ['removed', 'added'] as const) {
      const part = run.filter((o) => o.kind === kind)
      if (part.length) {
        const words = part.map((o) => (kind === 'removed' ? a[o.a]! : b[o.b]!))
        out.push({ kind, text: words.map((w) => w.word).join(' '), [kind === 'removed' ? 'pageA' : 'pageB']: words[0]!.page })
      }
    }
  }
  let run: Op[] = []
  let same: Op[] = []
  const flushSame = () => {
    if (same.length) {
      out.push({ kind: 'same', text: same.map((o) => a[o.a]!.word).join(' '), pageA: a[same[0]!.a]!.page, pageB: b[same[0]!.b]!.page })
      same = []
    }
  }
  for (const o of ops) {
    if (o.kind === 'same') {
      flush(run)
      run = []
      same.push(o)
    } else {
      flushSame()
      run.push(o)
    }
  }
  flush(run)
  flushSame()
  return out
}

/** Keeps a few words around each change instead of the whole unchanged text. */
export function shorten(text: string, first: boolean, last: boolean, words = 8): string {
  const w = text.split(' ')
  if (w.length <= words * 2 + 2 && !first && !last) return text
  const head = first ? '' : w.slice(0, words).join(' ')
  const tail = last ? '' : w.slice(-words).join(' ')
  if (first || last) return w.length <= words ? text : first ? `… ${tail}` : `${head} …`
  return `${head} … ${tail}`
}
