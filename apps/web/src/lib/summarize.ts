import { sentences, terms } from './words'

export type SummaryLength = 'short' | 'medium' | 'detailed'
const COUNT: Record<SummaryLength, number> = { short: 5, medium: 10, detailed: 20 }

export type SummaryLine = { text: string; page: number }

/**
 * Extractive summary: picks the most representative sentences, word for word, with their page.
 * It cannot invent anything, but it doesn't rephrase either. Runs in the browser.
 */
export function keySentences(pages: string[], length: SummaryLength = 'medium'): SummaryLine[] {
  const seen = new Set<string>()
  const all = pages.flatMap((text, p) =>
    sentences(text).map((s) => ({ text: s, page: p + 1, words: terms(s) })),
  )
  const rows = all.filter((s) => {
    const key = s.words.join(' ')
    if (s.words.length < 4 || s.words.length > 60 || seen.has(key)) return false // headings, tables, repeated footers
    seen.add(key)
    return true
  })
  if (!rows.length) return []

  const df = new Map<string, number>()
  const tf = new Map<string, number>()
  for (const r of rows) {
    for (const w of new Set(r.words)) df.set(w, (df.get(w) ?? 0) + 1)
    for (const w of r.words) tf.set(w, (tf.get(w) ?? 0) + 1)
  }
  // words the document keeps coming back to weigh more; words in almost every sentence don't
  const weight = (w: string) => Math.log(1 + tf.get(w)!) * Math.log(1 + rows.length / df.get(w)!)
  const scored = rows.map((r, i) => {
    const unique = [...new Set(r.words)]
    const base = unique.reduce((sum, w) => sum + weight(w), 0) / Math.sqrt(unique.length + 4)
    return { ...r, i, unique: new Set(unique), score: base * (i < 3 ? 1.25 : 1) } // openings usually state the topic
  })

  const picked: typeof scored = []
  const pool = scored.sort((a, b) => b.score - a.score).slice(0, 400)
  while (picked.length < COUNT[length] && pool.length) {
    let best = 0
    let bestValue = -Infinity
    pool.forEach((c, k) => {
      const overlap = Math.max(0, ...picked.map((p) => shared(c.unique, p.unique)))
      const value = c.score * (1 - overlap)
      if (value > bestValue) [best, bestValue] = [k, value]
    })
    picked.push(...pool.splice(best, 1))
  }
  return picked.sort((a, b) => a.i - b.i).map(({ text, page }) => ({ text, page }))
}

function shared(a: Set<string>, b: Set<string>): number {
  let n = 0
  for (const w of a) if (b.has(w)) n++
  return n / Math.min(a.size, b.size)
}

export const toMarkdown = (title: string, lines: SummaryLine[]) =>
  [
    `# Summary of ${title}`,
    'Key sentences picked from the document, word for word. Not written by an AI model.',
    lines.map((l) => `- ${l.text} [p. ${l.page}]`).join('\n'),
  ].join('\n\n') + '\n'
