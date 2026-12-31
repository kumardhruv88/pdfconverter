import { readdirSync, readFileSync } from 'node:fs'
import ts from 'typescript'
import { expect, it } from 'vitest'
import { ERRORS } from '@/lib/errors'
import { ENGINE_NOTES } from '@/lib/jobs'
import { PII_LABELS } from '@/lib/pii'
import { fieldsFor } from '@/lib/schema-form'
import { PLACE_LABELS } from '@/lib/sign-places'
import { categories, tools } from '@/lib/tools'
import de from './de.json'
import es from './es.json'
import fr from './fr.json'
import hi from './hi.json'
import pt from './pt.json'
import { pickLanguage, translate, type Dictionary } from './translate'

const all: Record<string, Dictionary> = { hi, es, fr, de, pt }
const holes = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort().join()
const wordy = (s: string) => /[A-Za-z]{2,}/.test(s)

/** Progress of a job. Only what our own code says: engines can add their own English words. */
const STAGES = ['Already small. Kept as it was.', 'starting', 'Uploading', 'Sending', 'Downloading', 'Working', 'Writing the summary', 'Placing', 'Signing', 'Cropped', 'Waiting ({1} ahead)', 'Reading page {1} of {2}',
  'Text blocks that could not be translated reliably and stayed in the original language: {1}.', 'draw', 'type', 'upload', 'Page not found']

/** `Page ${i} of ${n}` -> "Page {1} of {2}" */
function keyOf(n: ts.Node): string | null {
  if (ts.isStringLiteralLike(n)) return n.text
  if (!ts.isTemplateExpression(n)) return null
  return n.head.text + n.templateSpans.map((s, i) => `{${i + 1}}${s.literal.text}`).join('')
}

/** Every text in the source that is shown to people. */
function textsInCode(): Set<string> {
  const out = new Set<string>()
  const src = new URL('../', import.meta.url)
  for (const name of readdirSync(src, { recursive: true }) as string[]) {
    const file = name.replaceAll('\\', '/')
    if (!/\.tsx$|^lib\/(workflows|inspect)\.ts$/.test(file) || file === 'app/licenses/page.tsx') continue
    const root = ts.createSourceFile(file, readFileSync(new URL(file, src), 'utf8'), ts.ScriptTarget.Latest, true)
    /** All texts below a node, except inside calls such as tr('…') that are visited on their own. */
    const take = (n: ts.Node) => {
      const key = keyOf(n)
      if (key !== null) return void (wordy(key) && out.add(key))
      if (ts.isConditionalExpression(n)) return [n.whenTrue, n.whenFalse].forEach(take)
      if (ts.isBinaryExpression(n)) return /^(\|\||\?\?|&&)$/.test(n.operatorToken.getText()) ? [n.left, n.right].forEach(take) : undefined
      if (ts.isParenthesizedExpression(n)) take(n.expression)
    }
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n) && n.arguments[0]) {
        const f = n.expression.getText()
        // messages kept in state are translated where they are shown
        if (/^(t|tr|add|set(Error|Warning|Status|Note|FileNote|Busy|Message)|show)$/.test(f)) take(n.arguments[0])
        if (f === 'store' && n.arguments[1]) take(n.arguments[1])
      }
      if (ts.isPropertyAssignment(n) && /^(label|hint|message|why|error)$/.test(n.name.getText())) take(n.initializer)
      // { title, summary } describes a card; a title alone is the name of the browser tab
      if (ts.isPropertyAssignment(n) && /^(title|summary)$/.test(n.name.getText()) && n.parent.properties.some((p) => p.name?.getText() === 'summary')) take(n.initializer)
      if (ts.isPropertyAssignment(n) && file.endsWith('workflow-builder.tsx') && n.name.getText() === 'name') take(n.initializer)
      if (ts.isVariableDeclaration(n) && n.name.getText() === 'message' && n.initializer) take(n.initializer)
      if (ts.isVariableDeclaration(n) && n.name.getText() === 'NAMES') (n.initializer as ts.ArrayLiteralExpression).elements.forEach(take)
      if (ts.isJsxAttribute(n) && /^(label|title|summary)$/.test(n.name.getText()) && n.initializer) take(ts.isJsxExpression(n.initializer) ? n.initializer.expression! : n.initializer)
      if (ts.isJsxElement(n) && n.openingElement.tagName.getText() === 'T') {
        const text = n.children.filter(ts.isJsxText).map((c) => c.text).join('').trim()
        if (text) out.add(text)
      }
      ts.forEachChild(n, visit)
    }
    visit(root)
  }
  return out
}

/** Text placed in JSX without tr() would stay English in every language. */
function bareTexts(): string[] {
  const out: string[] = []
  const src = new URL('../components/', import.meta.url)
  for (const file of (readdirSync(src, { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx'))) {
    const root = ts.createSourceFile(file, readFileSync(new URL(file, src), 'utf8'), ts.ScriptTarget.Latest, true)
    const visit = (n: ts.Node) => {
      const inT = ts.isJsxElement(n.parent) && n.parent.openingElement.tagName.getText() === 'T'
      if (ts.isJsxText(n) && wordy(n.text) && !inT) out.push(`${file}: ${n.text.trim()}`)
      if (ts.isJsxAttribute(n) && /^(aria-label|placeholder|alt)$/.test(n.name.getText()) && n.initializer && ts.isStringLiteral(n.initializer) && wordy(n.initializer.text))
        out.push(`${file}: ${n.initializer.text}`)
      ts.forEachChild(n, visit)
    }
    ts.forEachChild(root, visit)
  }
  return out
}

it('has every text in every language', () => {
  const fields = tools.flatMap((t) => fieldsFor(t.options))
  const choices = fields.flatMap((f) => (f.kind === 'choice' ? f.options.map(String) : [])).filter((o) => /^[a-z-]{3,}$/.test(o) && !['jpg', 'png', 'webp', 'gif'].includes(o))
  const code = textsInCode()
  expect(code.size).toBeGreaterThan(200)
  const needed = new Set([
    ...code, ...STAGES, ...choices, ...categories.map((c) => c.name), ...tools.flatMap((t) => [t.name, t.summary]),
    ...fields.map((f) => f.label), ...Object.values(ERRORS), ...Object.values(ENGINE_NOTES), ...Object.values(PII_LABELS), ...Object.values(PLACE_LABELS),
  ])
  for (const [lang, words] of Object.entries(all)) {
    expect([...needed].filter((k) => !words[k]?.trim()), lang).toEqual([])
    expect(Object.keys(words).filter((k) => holes(k) !== holes(words[k]!)), lang).toEqual([])
  }
})

it('leaves no text in a component that can only be English', () => {
  expect(bareTexts().filter((x) => !x.includes('https://example.com'))).toEqual([])
})

it('fills in values and falls back to English', () => {
  expect(translate(hi, 'Remove {name}', { name: 'a.pdf' })).toBe('a.pdf हटाएँ')
  expect(translate(hi, 'Not translated {n}', { n: 3 })).toBe('Not translated 3')
  expect(translate(de, 'Reading page 3 of 12…')).toBe('Seite 3 von 12 wird gelesen…')
  expect(translate(null, 'Reading page 3 of 12…')).toBe('Reading page 3 of 12…')
})

it('picks the saved language, then the browser’s', () => {
  expect(pickLanguage('fr', ['hi-IN'])).toBe('fr')
  expect(pickLanguage(null, ['ta-IN', 'hi-IN', 'en'])).toBe('hi')
  expect(pickLanguage('xx', ['pt-BR'])).toBe('pt')
  expect(pickLanguage(null, ['ja'])).toBe('en')
})
