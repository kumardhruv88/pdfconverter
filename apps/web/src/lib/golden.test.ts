import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { passagesOf, search } from './search'

// the same questions the server's chat is scored on
const golden = JSON.parse(readFileSync(new URL('../../../backend/tests/rag/golden.json', import.meta.url), 'utf8')) as {
  pages: string[]
  answerable: { question: string; pages: number[] }[]
}

it('finds the page that answers the question', () => {
  const passages = passagesOf(golden.pages)
  const missed = (k: number) =>
    golden.answerable
      .map((q) => ({ ...q, got: search(passages, q.question, k).map((f) => f.page) }))
      .filter((q) => !q.got.some((p) => q.pages.includes(p)))
      .map((q) => `${q.question} -> ${q.got.join(',')}`)
  const n = golden.answerable.length
  expect(missed(3).length, missed(3).join('\n')).toBeLessThanOrEqual(n * 0.1)
  expect(missed(1).length, missed(1).join('\n')).toBeLessThanOrEqual(n * 0.3)
})
