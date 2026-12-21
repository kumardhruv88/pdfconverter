export type TextItem = { str: string; hasEOL?: boolean; transform?: number[]; height?: number }

/**
 * pdf.js text items -> readable text. Lines that belong together become one paragraph;
 * a wide vertical gap or a clear change of text size starts a new one ("\n\n").
 */
export function joinItems(items: TextItem[]): string {
  const lines: { text: string; y: number; size: number }[] = []
  let line: { text: string; y: number; size: number } | null = null
  for (const it of items) {
    const y = it.transform?.[5] ?? 0
    const size = it.height || Math.abs(it.transform?.[3] ?? 0)
    if (it.str) {
      line ??= { text: '', y, size: 0 }
      line.text += it.str
      line.size = Math.max(line.size, size)
    }
    if (it.hasEOL && line) {
      lines.push(line)
      line = null
    }
  }
  if (line) lines.push(line)

  let out = ''
  let last: (typeof lines)[number] | null = null
  for (const l of lines.filter((x) => x.text.trim())) {
    const text = l.text.replace(/\s+/g, ' ').trim()
    if (!last) out = text
    else {
      const size = Math.max(last.size, l.size) || 1
      const apart = Math.abs(last.y - l.y) > 1.9 * size || Math.abs(last.size - l.size) > 0.12 * size
      if (apart) out += `\n\n${text}`
      else if (/\p{L}-$/u.test(out) && /^\p{Ll}/u.test(text)) out = out.slice(0, -1) + text
      else out += ` ${text}`
    }
    last = l
  }
  return out
}
