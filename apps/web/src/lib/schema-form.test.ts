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
    const fields = fieldsFor({ properties: { tags: { type: 'array', items: { type: 'string' } } } })
    expect(toOptions(fields, { tags: 'a, b,' })).toEqual({ tags: ['a', 'b'] })
  })
  it('keeps commas in one-per-line fields', () => {
    const fields = fieldsFor(getTool('redact')!.options)
    const values = { ...defaultsFor(fields), terms: 'Doe, Jane\n\nAcme ', regex: '\\d{2,4}' }
    expect(toOptions(fields, values)).toMatchObject({ terms: ['Doe, Jane', 'Acme'], regex: ['\\d{2,4}'], stripMetadata: true })
    expect(fields.some((f) => f.key === 'boxes')).toBe(false)
  })
  it('gives OCR languages their own picker', () => {
    for (const id of ['ocr', 'pdf-to-word']) {
      const fields = fieldsFor(getTool(id)!.options)
      expect(fields[0]).toMatchObject({ key: 'languages', kind: 'languages', max: 4, default: ['eng'] })
      expect(toOptions(fields, { ...defaultsFor(fields), languages: ['eng', 'hin'] })).toMatchObject({ languages: ['eng', 'hin'] })
    }
  })
  it('humanizes keys', () => expect(humanize('addBlankForOdd')).toBe('Add Blank For Odd'))
})
