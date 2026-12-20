import { clientToolIds } from '@quire/pdf-client/ids'
import { categories, getTool, tools, toolsForMime, type ToolDef } from '@quire/tool-registry'

export { categories, getTool, tools, toolsForMime, type ToolDef }

export type ToolStatus = 'ready' | 'soon'

/** "ready" = runnable today in this build. Server tools become ready when the job API ships (Phase 1). */
export function toolStatus(tool: ToolDef): ToolStatus {
  return (clientToolIds as readonly string[]).includes(tool.id) ? 'ready' : 'soon'
}

export const toolHref = (id: string) => `/tools/${id}/`

export const categoryInk = (id: string) => categories.find((c) => c.id === id)?.ink ?? '#5A5F6B'

/** Accept attribute for a file input, from registry type ids. */
export function acceptFor(tool: ToolDef): string {
  const ext: Record<string, string> = {
    pdf: '.pdf',
    docx: '.doc,.docx,.odt,.rtf,.txt',
    pptx: '.ppt,.pptx,.odp',
    xlsx: '.xls,.xlsx,.ods,.csv',
    image: '.jpg,.jpeg,.png,.webp,.gif,.bmp,.heic',
    html: '.html,.htm',
  }
  return tool.accepts.map((a) => ext[a]).filter(Boolean).join(',')
}

/** Desk suggestions: tools that accept every dropped file, ready ones first, popular order. */
const POPULAR = ['merge', 'compress', 'page-numbers', 'watermark', 'rotate', 'split', 'ocr', 'pdf-to-word', 'sign']
export function suggestFor(files: File[]): ToolDef[] {
  if (!files.length) return []
  const sets = files.map((f) => new Set(toolsForMime(f.type || guessMime(f.name)).map((t) => t.id)))
  const common = tools.filter((t) => sets.every((s) => s.has(t.id)))
  const rank = (t: ToolDef) => (toolStatus(t) === 'ready' ? 0 : 100) + (POPULAR.indexOf(t.id) + 1 || 50)
  return common.sort((a, b) => rank(a) - rank(b)).slice(0, 6)
}

export function guessMime(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  const map: Record<string, string> = {
    pdf: 'application/pdf',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    doc: 'application/msword',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    csv: 'text/csv',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
  }
  return map[ext] ?? 'application/octet-stream'
}
