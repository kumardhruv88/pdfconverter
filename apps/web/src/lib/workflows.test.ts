import { describe, expect, it, vi } from 'vitest'

vi.mock('./site', () => ({ site: { apiUrl: 'https://api.example/api/v1' } }))

import { fieldsFor } from './schema-form'
import { getTool } from './tools'
import { checkSteps, exportWorkflows, loadWorkflows, parseWorkflows, questionsFor, runSteps, saveWorkflows, toValues, typesOf, type Step } from './workflows'

const step = (tool: string, options = {}): Step => ({ tool, options })
const pdf = (name: string) => new File(['x'], name, { type: 'application/pdf' })

describe('checkSteps', () => {
  const messages = (steps: Step[], input = ['pdf']) => checkSteps(steps, input).map((i) => i.step)
  it('accepts a working chain', () => expect(messages([step('merge'), step('compress'), step('protect')])).toEqual([]))
  it('starts from Office files', () => expect(messages([step('word-to-pdf'), step('watermark')], ['docx'])).toEqual([]))
  it('rejects a wrong input and a wrong hand-over', () => {
    expect(messages([step('word-to-pdf')])).toEqual([0])
    expect(messages([step('pdf-to-word'), step('compress')])).toEqual([1])
  })
  it('rejects tools that need the user, and work after Protect', () => {
    expect(messages([step('crop')])).toEqual([0])
    expect(messages([step('protect'), step('compress')])).toEqual([1])
    expect(messages([step('protect'), step('unlock'), step('compress')])).toEqual([])
  })
  it('limits the length', () => expect(messages(Array(9).fill(step('rotate')))).toEqual([8]))
})

it('asks for passwords and never saves them', () => {
  const steps = [step('compress'), step('protect', { password: 'hunter2' })]
  let saved = ''
  saveWorkflows({ setItem: (_, v) => void (saved = v) }, [{ id: '1', name: 'Mine', steps }])
  expect(saved).not.toContain('hunter2')
  const [back] = loadWorkflows({ getItem: () => saved })
  expect(questionsFor(back!.steps).map((q) => [q.step, q.field.key])).toEqual([[1, 'password']])
  expect(questionsFor([step('protect')]).map((q) => q.field.key)).toContain('password')
  expect(questionsFor(steps).filter((q) => q.field.key === 'password')).toEqual([])
})

it('asks what to redact when nobody said', () => {
  expect(questionsFor([step('redact')]).map((q) => q.field.key)).toEqual(['terms'])
  expect(questionsFor([step('redact', { terms: ['x'] })])).toEqual([])
})

it('ignores damaged storage', () => {
  expect(loadWorkflows({ getItem: () => '{oops' })).toEqual([])
  expect(loadWorkflows({ getItem: () => '[{"id":"1","name":"x","steps":[{"tool":"gone"}]}, null]' })).toEqual([])
})

it('exports without passwords and reads the file back', () => {
  const text = exportWorkflows([{ id: '1', name: 'Mine', steps: [step('protect', { password: 'hunter2' })] }])
  expect(text).not.toContain('hunter2')
  expect(parseWorkflows(text)).toMatchObject([{ name: 'Mine', steps: [{ tool: 'protect' }] }])
  expect(parseWorkflows('{"not":"a list"}')).toEqual([])
})

it('knows file types', () => expect(typesOf([pdf('a.pdf'), { name: 'b.docx', type: '' }])).toEqual(['pdf', 'docx']))

it('turns saved options into form values', () => {
  const fields = fieldsFor(getTool('redact')!.options)
  expect(toValues(fields, { terms: ['a', 'b'] })).toMatchObject({ terms: 'a\nb', stripMetadata: true })
})

describe('runSteps', () => {
  const calls: [string, string[], Record<string, unknown>][] = []
  const run = async (tool: { id: string }, files: File[], options: Record<string, unknown>) => {
    calls.push([tool.id, files.map((f) => f.name), options])
    if (tool.id === 'compress') throw Object.assign(new Error(), { code: 'RATE_LIMITED' })
    return tool.id === 'merge' ? ['merged.pdf'] : files.map((f) => `${tool.id}-${f.name}`)
  }
  const go = (steps: Step[], answers: Record<string, unknown>[] = []) =>
    runSteps(steps, [pdf('a.pdf'), pdf('b.pdf')], answers, run, pdf, () => {})

  it('feeds each step with the files of the one before', async () => {
    const out = await go([step('redact'), step('merge'), step('protect', { password: '$prompt' })], [{}, {}, { password: 'pw' }])
    expect(out).toEqual(['protect-merged.pdf'])
    expect(calls.map((x) => x[1])).toEqual([['a.pdf'], ['b.pdf'], ['redact-a.pdf', 'redact-b.pdf'], ['merged.pdf']])
    expect(calls.at(-1)![2].password).toBe('pw')
  })
  it('says which step failed', () =>
    expect(go([step('rotate'), step('compress')])).rejects.toMatchObject({ step: 1, code: 'RATE_LIMITED' }))
})
