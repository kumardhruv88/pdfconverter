import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { ERRORS } from '@/lib/errors'
import { fieldsFor } from '@/lib/schema-form'
import { categories, tools } from '@/lib/tools'
import de from './de.json'
import es from './es.json'
import fr from './fr.json'
import hi from './hi.json'
import pt from './pt.json'
import { pickLanguage, translate, type Dictionary } from './translate'

const all: Record<string, Dictionary> = { hi, es, fr, de, pt }
const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join()

/** Everything written as t('…') or <T>…</T> in the source. */
function usedInCode(): string[] {
  const src = new URL('../', import.meta.url)
  const out: string[] = []
  for (const f of readdirSync(src, { recursive: true }) as string[]) {
    if (!f.endsWith('.tsx')) continue
    const code = readFileSync(new URL(f.replaceAll('\\', '/'), src), 'utf8')
    for (const m of code.matchAll(/\btr?\(\s*(['"])((?:(?!\1).)+)\1/g)) out.push(m[2]!)
    for (const m of code.matchAll(/<T>([^<{]+)<\/T>/g)) out.push(m[1]!.trim())
  }
  return out
}

it('has every text of the main screens in every language', () => {
  const fields = tools.flatMap((t) => fieldsFor(t.options))
  const choices = fields.flatMap((f) => (f.kind === 'choice' ? f.options.map(String) : [])).filter((o) => /^[a-z-]{3,}$/.test(o) && !['jpg', 'png'].includes(o))
  const code = usedInCode()
  expect(code.length).toBeGreaterThan(60)
  const needed = new Set([...code, ...categories.map((c) => c.name), ...tools.flatMap((t) => [t.name, t.summary]), ...fields.map((f) => f.label), ...choices, ...Object.values(ERRORS)])
  for (const [lang, words] of Object.entries(all)) {
    expect([...needed].filter((k) => !words[k]?.trim()), lang).toEqual([])
    expect(Object.keys(words).filter((k) => holes(k) !== holes(words[k]!)), lang).toEqual([])
  }
})

it('fills in values and falls back to English', () => {
  expect(translate(hi, 'Remove {name}', { name: 'a.pdf' })).toBe('a.pdf हटाएँ')
  expect(translate(hi, 'Not translated {n}', { n: 3 })).toBe('Not translated 3')
})

it('picks the saved language, then the browser’s', () => {
  expect(pickLanguage('fr', ['hi-IN'])).toBe('fr')
  expect(pickLanguage(null, ['ta-IN', 'hi-IN', 'en'])).toBe('hi')
  expect(pickLanguage('xx', ['pt-BR'])).toBe('pt')
  expect(pickLanguage(null, ['ja'])).toBe('en')
})
