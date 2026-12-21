import { PDFDocument, PDFName } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { forms, readForm, type FormValues } from './forms'

const buffer = (b: Uint8Array) => b.slice().buffer as ArrayBuffer

async function sample(): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([400, 400])
  const form = doc.getForm()
  const name = form.createTextField('person.name')
  name.addToPage(page, { x: 20, y: 350, width: 200, height: 20 })
  name.enableRequired()
  const code = form.createTextField('code')
  code.setMaxLength(4)
  code.addToPage(page, { x: 20, y: 320, width: 200, height: 20 })
  form.createCheckBox('agree').addToPage(page, { x: 20, y: 290, width: 15, height: 15 })
  const size = form.createRadioGroup('size')
  size.addOptionToPage('small', page, { x: 20, y: 260, width: 15, height: 15 })
  size.addOptionToPage('large', page, { x: 60, y: 260, width: 15, height: 15 })
  const country = form.createDropdown('country')
  country.setOptions(['India', 'Spain'])
  country.addToPage(page, { x: 20, y: 220, width: 200, height: 20 })
  const locked = form.createTextField('office use')
  locked.enableReadOnly()
  locked.addToPage(page, { x: 20, y: 190, width: 200, height: 20 })
  return buffer(await doc.save())
}

const fill = async (values: FormValues, flatten = false) => {
  const [out] = await forms.run([{ name: 'f.pdf', bytes: await sample() }], { values, flatten }, () => {})
  return buffer(out!.bytes)
}
const VALUES = { 'person.name': 'Asha Rao', code: '1234', agree: true, size: 'large', country: 'Spain' }

describe('forms', () => {
  it('lists the fields a person can fill', async () => {
    const { fields, signed } = await readForm(await sample())
    expect(fields.map((f) => [f.name, f.kind])).toEqual([
      ['person.name', 'text'], ['code', 'text'], ['agree', 'checkbox'], ['size', 'radio'], ['country', 'choice'],
    ])
    expect(fields[0]!.required).toBe(true)
    expect(fields[1]!.maxLength).toBe(4)
    expect(fields[4]!.options).toEqual(['India', 'Spain'])
    expect(signed).toBe(false)
  })

  it('fills every kind and keeps the form editable', async () => {
    const { fields } = await readForm(await fill(VALUES))
    expect(Object.fromEntries(fields.map((f) => [f.name, f.value]))).toEqual(VALUES)
  })

  it('flattens into plain page content', async () => {
    const doc = await PDFDocument.load(await fill(VALUES, true))
    expect(doc.getForm().getFields()).toEqual([])
  })

  it('keeps letters the built-in font lacks, and refuses to flatten them away', async () => {
    const out = await fill({ 'person.name': 'आशा राव' })
    expect((await readForm(out)).fields[0]!.value).toBe('आशा राव')
    const doc = await PDFDocument.load(out)
    expect(String(doc.getForm().acroForm.dict.get(PDFName.of('NeedAppearances')))).toBe('true')
    await expect(fill({ 'person.name': 'आशा' }, true)).rejects.toMatchObject({ code: 'UNSUPPORTED_TEXT' })
  })

  it('reports a value that does not fit, and a PDF without a form', async () => {
    await expect(fill({ code: '12345' })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    const empty = await PDFDocument.create()
    empty.addPage()
    const bytes = buffer(await empty.save())
    await expect(forms.run([{ name: 'x.pdf', bytes }], {}, () => {})).rejects.toMatchObject({ code: 'NO_FORM' })
  })
})
