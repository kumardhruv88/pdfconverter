/** Turns a tool's options JSON Schema (from the registry) into form field descriptors. */

type Schema = {
  title?: string
  type?: string
  enum?: (string | number)[]
  default?: unknown
  minimum?: number
  maximum?: number
  maxLength?: number
  maxItems?: number
  items?: Schema
  'x-ui'?: string
  'x-secret'?: boolean
}

export type Field =
  | { key: string; label: string; kind: 'choice'; options: (string | number)[]; default: string | number }
  | { key: string; label: string; kind: 'select'; options: { value: string; label: string }[]; default: string }
  | { key: string; label: string; kind: 'toggle'; default: boolean }
  | { key: string; label: string; kind: 'number'; min?: number; max?: number; step: number; default: number; slider: boolean }
  | { key: string; label: string; kind: 'color'; default: string }
  | { key: string; label: string; kind: 'languages'; max: number; default: string[] }
  | { key: string; label: string; kind: 'lines'; default: string }
  | { key: string; label: string; kind: 'text' | 'password' | 'page-range' | 'list'; default: string; required: boolean }

export const humanize = (key: string) =>
  key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase())

export function fieldsFor(options: Record<string, unknown>): Field[] {
  const props = (options.properties ?? {}) as Record<string, Schema>
  const required = new Set((options.required ?? []) as string[])
  // x-ui: hidden = set by a custom UI (e.g. Organize's page grid), not the generic form
  return Object.entries(props)
    .filter(([, s]) => s['x-ui'] !== 'hidden')
    .map(([key, s]): Field => {
    const label = s.title ?? humanize(key)
    if (s.enum && s['x-ui'] === 'language') {
      const names = new Intl.DisplayNames(['en'], { type: 'language' })
      const options = s.enum.map((v) => ({ value: String(v), label: names.of(String(v)) ?? String(v) }))
      return { key, label, kind: 'select', options, default: String(s.default ?? s.enum[0]) }
    }
    if (s.enum) return { key, label, kind: 'choice', options: s.enum, default: (s.default as string | number) ?? s.enum[0]! }
    if (s.type === 'boolean') return { key, label, kind: 'toggle', default: Boolean(s.default) }
    if (s.type === 'integer' || s.type === 'number') {
      const fallback = s.minimum ?? 0
      return { key, label, kind: 'number', min: s.minimum, max: s.maximum, step: s.type === 'integer' ? 1 : 0.05, default: (s.default as number) ?? fallback, slider: s['x-ui'] === 'slider' }
    }
    if (s['x-ui'] === 'languages') {
      return { key, label: 'Languages in the document', kind: 'languages', max: s.maxItems ?? 4, default: (s.default as string[]) ?? [] }
    }
    if (s['x-ui'] === 'color') return { key, label, kind: 'color', default: (s.default as string) ?? '#000000' }
    if (s['x-ui'] === 'lines') return { key, label, kind: 'lines', default: '' }
    if (s.type === 'array') {
      const d = Array.isArray(s.default) ? (s.default as string[]).join(', ') : ''
      return { key, label, kind: 'list', default: d, required: required.has(key) }
    }
    const kind = s['x-secret'] ? 'password' : s['x-ui'] === 'page-range' ? 'page-range' : 'text'
    return { key, label, kind, default: (s.default as string) ?? '', required: required.has(key) }
  })
}

export function defaultsFor(fields: Field[]): Record<string, unknown> {
  return Object.fromEntries(fields.map((f) => [f.key, f.default]))
}

/** Form state -> typed options payload (drops empty optional strings, splits lists). */
export function toOptions(fields: Field[], values: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const f of fields) {
    const v = values[f.key]
    if (f.kind === 'lines') {
      const lines = String(v ?? '').split('\n').map((x) => x.trim()).filter(Boolean)
      if (lines.length) out[f.key] = lines
    } else if (f.kind === 'list') {
      const items = String(v ?? '').split(',').map((x) => x.trim()).filter(Boolean)
      if (items.length) out[f.key] = items
    } else if (f.kind === 'languages') {
      if (Array.isArray(v) && v.length) out[f.key] = v
    } else if (f.kind === 'number') {
      out[f.key] = Number(v)
    } else if (f.kind === 'text' || f.kind === 'password' || f.kind === 'page-range') {
      if (String(v ?? '') !== '' || f.required) out[f.key] = String(v ?? '')
    } else {
      out[f.key] = v
    }
  }
  return out
}
