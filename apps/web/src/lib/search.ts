import { sentences, terms } from './words'

export type Passage = { text: string; page: number; words: string[] }
export type Found = { text: string; page: number; score: number }

/** Splits pages into passages of a few sentences, never across a page, so each has one page number. */
export function passagesOf(pages: string[], maxWords = 90): Passage[] {
  const out: Passage[] = []
  pages.forEach((text, p) => {
    let buffer: string[] = []
    let size = 0
    const flush = () => {
      if (buffer.length) out.push({ text: buffer.join(' '), page: p + 1, words: terms(buffer.join(' ')) })
      buffer = []
      size = 0
    }
    for (const s of sentences(text)) {
      const n = s.split(/\s+/).length
      if (size && size + n > maxWords) flush()
      buffer.push(s)
      size += n
    }
    flush()
  })
  return out
}

/** BM25 keyword search. Empty when no word of the question occurs in the document. */
export function search(passages: Passage[], question: string, limit = 4): Found[] {
  const query = [...new Set(terms(question))]
  const n = passages.length
  if (!query.length || !n) return []
  const average = passages.reduce((s, p) => s + p.words.length, 0) / n || 1
  const idf = new Map(
    query.map((q) => {
      const df = passages.filter((p) => p.words.includes(q)).length
      return [q, Math.log(1 + (n - df + 0.5) / (df + 0.5))]
    }),
  )
  return passages
    .map((p) => {
      let score = 0
      for (const q of query) {
        const tf = p.words.filter((w) => w === q).length
        score += (idf.get(q)! * tf * 2.2) / (tf + 1.2 * (0.25 + (0.75 * p.words.length) / average))
      }
      return { text: p.text, page: p.page, score }
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
}
