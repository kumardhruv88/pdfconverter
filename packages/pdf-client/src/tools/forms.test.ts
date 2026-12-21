import { degrees, PDFDict, PDFDocument, PDFName, PDFString } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { forms, readForm, type FormValues, type NewField } from './forms'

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

  it('flattens fields without a picture for their state, and keeps hidden ones hidden', async () => {
    const doc = await PDFDocument.load(await sample())
    const form = doc.getForm()
    form.getCheckBox('agree').acroField.getWidgets()[0]!.dict.lookup(PDFName.of('AP'), PDFDict).lookup(PDFName.of('N'), PDFDict).delete(PDFName.of('Off'))
    form.getTextField('code').acroField.getWidgets()[0]!.dict.delete(PDFName.of('AP'))
    form.getTextField('person.name').acroField.getWidgets()[0]!.dict.set(PDFName.of('F'), doc.context.obj(2))
    const bytes = buffer(await doc.save({ updateFieldAppearances: false }))
    const [out] = await forms.run([{ name: 'f.pdf', bytes }], { flatten: true }, () => {})
    expect((await PDFDocument.load(out!.bytes)).getForm().getFields()).toEqual([])
  })

  it('shows the label of a choice and stores its code', async () => {
    const doc = await PDFDocument.load(await sample())
    const field = doc.getForm().getDropdown('country').acroField.dict
    field.set(PDFName.of('Opt'), doc.context.obj([['IN', 'India'], ['ES', 'Spain']].map((o) => o.map((x) => PDFString.of(x)))))
    field.set(PDFName.of('V'), PDFString.of('IN'))
    const bytes = buffer(await doc.save({ updateFieldAppearances: false }))
    const country = async (b: ArrayBuffer) => (await readForm(b)).fields.find((f) => f.name === 'country')
    expect(await country(bytes)).toMatchObject({ value: 'India', options: ['India', 'Spain'] })
    const [out] = await forms.run([{ name: 'f.pdf', bytes }], { values: { country: 'Spain' } }, () => {})
    expect(await country(buffer(out!.bytes))).toMatchObject({ value: 'Spain' })
    expect((await PDFDocument.load(out!.bytes)).getForm().getDropdown('country').getSelected()).toEqual(['ES'])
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

describe('adding fields', () => {
  const blank = async (angle = 0) => {
    const doc = await PDFDocument.create()
    doc.addPage([400, 800]).setRotation(degrees(angle))
    return buffer(await doc.save())
  }
  const add = async (fields: NewField[], angle = 0) =>
    buffer((await forms.run([{ name: 'f.pdf', bytes: await blank(angle) }], { fields }, () => {}))[0]!.bytes)
  const at = { page: 1, x: 0.1, y: 0.05, w: 0.5, h: 0.05 }

  it('makes every kind, with unique names, ready to fill', async () => {
    const pdf = await add([
      { ...at, kind: 'text', name: 'Name', required: true },
      { ...at, y: 0.2, kind: 'text', name: 'Name' },
      { ...at, y: 0.3, h: 0.2, kind: 'multiline', name: 'a.b' },
      { ...at, y: 0.6, w: 0.05, kind: 'checkbox', name: '' },
      { ...at, y: 0.7, kind: 'choice', name: 'Size', options: ['S', ' M ', 'M', ''] },
    ])
    const { fields } = await readForm(pdf)
    expect(fields.map((f) => [f.name, f.kind])).toEqual([['Name', 'text'], ['Name 2', 'text'], ['a b', 'text'], ['Field', 'checkbox'], ['Size', 'choice']])
    expect(fields[0]!.required).toBe(true)
    expect(fields[2]!.multiline).toBe(true)
    expect(fields[4]!.options).toEqual(['S', 'M'])
    const [filled] = await forms.run([{ name: 'f.pdf', bytes: pdf }], { values: { Name: 'Asha', Field: true, Size: 'M' } }, () => {})
    expect((await readForm(buffer(filled!.bytes))).fields.map((f) => f.value)).toEqual(['Asha', '', '', true, 'M'])
  })

  it('puts the field where it was drawn on rotated pages', async () => {
    // displayed page is 800 x 400 for 90 and 270
    const rects: Record<number, number[]> = { 0: [40, 720, 200, 40], 90: [20, 80, 20, 400], 180: [160, 40, 200, 40], 270: [360, 320, 20, 400] }
    for (const [angle, [x, y, width, height]] of Object.entries(rects)) {
      const doc = await PDFDocument.load(await add([{ ...at, kind: 'text', name: 'n' }], Number(angle)))
      const [w] = doc.getForm().getTextField('n').acroField.getWidgets()
      const r = w!.getRectangle()
      expect([r.x, r.y, r.width, r.height].map(Math.round)).toEqual([x, y, width, height])
      expect(w!.getAppearanceCharacteristics()?.getRotation() ?? 0).toBe(Number(angle))
    }
  })

  it('explains what is missing', async () => {
    await expect(add([])).rejects.toMatchObject({ code: 'NOTHING_PLACED' })
    await expect(add([{ ...at, kind: 'choice', name: 'x', options: [] }])).rejects.toMatchObject({ code: 'NO_CHOICES' })
    await expect(add([{ ...at, page: 9, kind: 'text', name: 'x' }])).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
  })
})
