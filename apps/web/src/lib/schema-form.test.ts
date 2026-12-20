import { getTool } from '@quire/tool-registry'
import { describe, expect, it } from 'vitest'
import { defaultsFor, fieldsFor, humanize, toOptions } from './schema-form'

describe('schema-form', () => {
  it('maps registry option schemas to fields', () => {
    const fields = fieldsFor(getTool('watermark')!.options)
    const kinds = Object.fromEntries(fields.map((f) => [f.key, f.kind]))
    expect(kinds).toEqual({ text: 'text', opacity: 'number', rotation: 'number', position: 'choice', pages: 'page-range' })
  })
  it('marks secret fields as password inputs', () => {
    expect(fieldsFor(getTool('protect')!.options).find((f) => f.key === 'password')?.kind).toBe('password')
  })
  it('builds typed options from defaults', () => {
    const fields = fieldsFor(getTool('page-numbers')!.options)
    const opts = toOptions(fields, defaultsFor(fields))
    expect(opts).toMatchObject({ position: 'bottom-center', start: 1, format: '{n}', pages: 'all', skipFirst: false })
  })
  it('splits list fields', () => {
    const fields = fieldsFor(getTool('ocr')!.options)
    expect(toOptions(fields, { languages: 'eng, hin', force: false })).toEqual({ languages: ['eng', 'hin'], force: false })
  })
  it('humanizes keys', () => expect(humanize('addBlankForOdd')).toBe('Add Blank For Odd'))
})
