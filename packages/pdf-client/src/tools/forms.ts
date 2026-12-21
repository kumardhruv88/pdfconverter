import {
  degrees, PDFBool, PDFCheckBox, PDFDict, PDFDropdown, PDFName, PDFNumber, PDFOptionList, PDFRadioGroup, PDFSignature, PDFStream, PDFTextField, rgb,
  StandardFonts, type PDFDocument, type PDFField, type PDFFont,
} from 'pdf-lib'
import { displaySize, pageAngle, toPageRect, type Box } from '../geometry'
import { loadPdf, savePdf, stem } from '../load'
import { ToolError, type ClientTool, type Output } from '../types'

export type FormField = {
  name: string
  kind: 'text' | 'checkbox' | 'radio' | 'choice'
  value: string | boolean
  options?: string[]
  multiline?: boolean
  maxLength?: number
  required: boolean
}
export type FormInfo = { fields: FormField[]; signed: boolean }
export type FormValues = Record<string, string | boolean>

/** A field to add. x, y, w, h are fractions of the displayed page from its top-left corner; pages start at 1. */
export type NewField = Box & {
  page: number
  kind: 'text' | 'multiline' | 'checkbox' | 'choice'
  name: string
  options?: string[]
  required?: boolean
  border?: boolean
}

type Choice = PDFDropdown | PDFOptionList
const isChoice = (field: PDFField): field is Choice => field instanceof PDFDropdown || field instanceof PDFOptionList

/** A choice can store a code ("IN") for the label people see ("India"). */
const choices = (field: Choice) =>
  field.acroField.getOptions().map(({ value, display }) => ({ code: value, label: (display ?? value).decodeText() }))

function describe(field: PDFField): FormField | null {
  const base = { name: field.getName(), required: field.isRequired() }
  if (field.isReadOnly()) return null
  if (field instanceof PDFTextField) {
    let value = ''
    try {
      value = field.getText() ?? ''
    } catch {
      return null // rich text: writing plain text into it would destroy the formatting
    }
    return { ...base, kind: 'text', value, multiline: field.isMultiline(), maxLength: field.getMaxLength() }
  }
  if (field instanceof PDFCheckBox) return { ...base, kind: 'checkbox', value: field.isChecked() }
  if (field instanceof PDFRadioGroup) return { ...base, kind: 'radio', value: field.getSelected() ?? '', options: field.getOptions() }
  if (isChoice(field)) {
    const stored = field.getSelected()[0] ?? ''
    const all = choices(field)
    const value = all.find((c) => c.code.decodeText() === stored)?.label ?? stored
    return { ...base, kind: 'choice', value, options: [...new Set(all.map((c) => c.label))] }
  }
  return null // buttons and signatures
}

/** The fields a person can fill in, in document order. */
export async function readForm(bytes: ArrayBuffer): Promise<FormInfo> {
  const doc = await loadPdf(bytes)
  const fields = doc.getForm().getFields()
  return {
    fields: fields.map(describe).filter((f): f is FormField => f !== null),
    signed: fields.some((f) => f instanceof PDFSignature && f.acroField.dict.has(PDFName.of('V'))),
  }
}

function write(field: PDFField, value: string | boolean): void {
  if (field instanceof PDFTextField) return field.setText(String(value) || undefined)
  if (field instanceof PDFCheckBox) return value ? field.check() : field.uncheck()
  if (field instanceof PDFRadioGroup || field instanceof PDFDropdown || field instanceof PDFOptionList) {
    return value === '' ? field.clear() : field.select(String(value))
  }
}

const HIDDEN = 2 | 32 // annotation flags: Hidden, NoView

/** pdf-lib can only flatten widgets that have a picture for their state: give the others one. */
function completeAppearances(doc: PDFDocument, field: PDFField, font: PDFFont): void {
  const [AP, Normal, Off] = [PDFName.of('AP'), PDFName.of('N'), PDFName.of('Off')]
  const empty = () => doc.context.register(doc.context.stream('', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 1, 1] }))
  const look = (dict: PDFDict) => dict.lookupMaybe(AP, PDFDict)?.lookup(Normal)
  const widgets = field.acroField.getWidgets()
  if ((field instanceof PDFTextField || isChoice(field)) && widgets.some((w) => !look(w.dict))) {
    try {
      field.updateAppearances(font)
    } catch {
      throw new ToolError('UNSUPPORTED_TEXT')
    }
  }
  for (const { dict } of widgets) {
    const normal = look(dict)
    const flags = dict.lookup(PDFName.of('F'))
    const hidden = flags instanceof PDFNumber && (flags.asNumber() & HIDDEN) !== 0
    if (hidden || !normal) dict.set(AP, doc.context.obj({ N: empty() }))
    else if (normal instanceof PDFDict && !(normal instanceof PDFStream)) {
      if (!normal.has(Off)) normal.set(Off, empty())
      dict.lookup(AP, PDFDict).set(Normal, normal) // direct, where pdf-lib looks for it
    }
  }
}

async function addFields(doc: PDFDocument, fields: NewField[]): Promise<void> {
  const form = doc.getForm()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const names = new Set(form.getFields().map((f) => f.getName()))
  for (const f of fields) {
    const page = doc.getPages()[f.page - 1]
    if (!page || !(f.w > 0) || !(f.h > 0)) throw new ToolError('VALIDATION_ERROR', 'field outside the document')
    // a dot would nest the field inside another one
    const base = f.name.replace(/\./g, ' ').replace(/\s+/g, ' ').trim() || 'Field'
    let name = base
    for (let n = 2; names.has(name); n++) name = `${base} ${n}`
    names.add(name)

    const { width, height } = displaySize(page)
    const rect = toPageRect(page, { x: f.x * width, y: f.y * height, w: f.w * width, h: f.h * height })
    const look = {
      ...rect,
      rotate: degrees(pageAngle(page)),
      borderWidth: f.border ? 1 : 0,
      ...(f.border ? { borderColor: rgb(0.45, 0.45, 0.5) } : {}),
    }
    const field =
      f.kind === 'checkbox' ? form.createCheckBox(name) : f.kind === 'choice' ? form.createDropdown(name) : form.createTextField(name)
    if (field instanceof PDFDropdown) {
      const options = [...new Set((f.options ?? []).map((o) => o.trim()).filter(Boolean))]
      if (!options.length) throw new ToolError('NO_CHOICES')
      try {
        options.forEach((o) => font.encodeText(o))
      } catch {
        throw new ToolError('UNSUPPORTED_TEXT')
      }
      field.setOptions(options)
    }
    if (f.required) field.enableRequired()
    if (field instanceof PDFCheckBox) field.addToPage(page, look)
    else {
      field.addToPage(page, { ...look, font })
      if (f.kind === 'multiline' && field instanceof PDFTextField) field.enableMultiline()
      // the automatic size grows with the box: keep it readable but not huge
      if (f.kind === 'multiline') field.setFontSize(11)
      else field.setFontSize(Math.min(12, Math.max(6, f.h * height * 0.65)))
    }
    // pdf-lib moves rotated widgets around their corner: put it back where it was drawn
    for (const w of field.acroField.getWidgets()) w.setRectangle(rect)
    if (field instanceof PDFCheckBox) field.updateAppearances()
    else field.updateAppearances(font)
  }
}

export const forms: ClientTool<{ values?: FormValues; flatten?: boolean; fields?: NewField[] }> = {
  id: 'forms',
  async run(files, { values = {}, flatten = false, fields }, progress) {
    const outputs: Output[] = []
    for (const [i, f] of files.entries()) {
      const doc = await loadPdf(f.bytes)
      if (fields) {
        if (!fields.length) throw new ToolError('NOTHING_PLACED')
        await addFields(doc, fields)
        outputs.push({ name: `${stem(f.name)}_form.pdf`, bytes: await savePdf(doc, false), mime: 'application/pdf' })
        continue
      }
      const form = doc.getForm()
      const all = form.getFields()
      if (!all.length) throw new ToolError('NO_FORM')
      const changed: PDFField[] = []
      for (const field of all) {
        const value = values[field.getName()]
        const old = describe(field)
        if (value === undefined || !old || old.value === value) continue
        try {
          write(field, value)
        } catch (e) {
          throw new ToolError('VALIDATION_ERROR', (e as Error).message)
        }
        changed.push(field)
      }

      const font = await doc.embedFont(StandardFonts.Helvetica)
      let drawn = true
      for (const field of changed) {
        try {
          if (field instanceof PDFTextField || field instanceof PDFDropdown || field instanceof PDFOptionList) field.updateAppearances(font)
          else if ((field instanceof PDFCheckBox || field instanceof PDFRadioGroup) && field.needsAppearancesUpdate()) field.updateAppearances()
        } catch {
          drawn = false // the built-in fonts have no letters outside Latin: let the PDF reader draw them
          for (const w of field.acroField.getWidgets()) w.dict.delete(PDFName.of('AP'))
        }
      }
      for (const field of changed) {
        // after drawing, which shows the stored value: the label is for people, the code for whoever reads the form
        if (!isChoice(field)) continue
        const code = choices(field).find((c) => c.label === values[field.getName()])?.code
        if (code) field.acroField.dict.set(PDFName.of('V'), code)
      }
      if (!drawn) {
        if (flatten) throw new ToolError('UNSUPPORTED_TEXT')
        form.acroForm.dict.set(PDFName.of('NeedAppearances'), PDFBool.True)
      }
      if (flatten) {
        all.forEach((field) => completeAppearances(doc, field, font))
        form.flatten({ updateFieldAppearances: false })
      }
      outputs.push({ name: `${stem(f.name)}_filled.pdf`, bytes: await savePdf(doc, false), mime: 'application/pdf' })
      progress((i + 1) / files.length, `Filled ${f.name}`)
    }
    return outputs
  },
}
