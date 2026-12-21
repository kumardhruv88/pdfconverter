import {
  PDFBool, PDFCheckBox, PDFDropdown, PDFName, PDFOptionList, PDFRadioGroup, PDFSignature, PDFTextField, StandardFonts, type PDFField,
} from 'pdf-lib'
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
  if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
    return { ...base, kind: 'choice', value: field.getSelected()[0] ?? '', options: field.getOptions() }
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

export const forms: ClientTool<{ values?: FormValues; flatten?: boolean }> = {
  id: 'forms',
  async run(files, { values = {}, flatten = false }, progress) {
    const outputs: Output[] = []
    for (const [i, f] of files.entries()) {
      const doc = await loadPdf(f.bytes)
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
      if (!drawn) {
        if (flatten) throw new ToolError('UNSUPPORTED_TEXT')
        form.acroForm.dict.set(PDFName.of('NeedAppearances'), PDFBool.True)
      }
      if (flatten) form.flatten({ updateFieldAppearances: false })
      outputs.push({ name: `${stem(f.name)}_filled.pdf`, bytes: await savePdf(doc, false), mime: 'application/pdf' })
      progress((i + 1) / files.length, `Filled ${f.name}`)
    }
    return outputs
  },
}
