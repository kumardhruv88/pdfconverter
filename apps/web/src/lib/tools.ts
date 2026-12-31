import { clientToolIds } from '@quire/pdf-client/ids'
import { categories, getTool, tools, toolsForMime, typesForMime, type ToolDef } from '@quire/tool-registry'
import { SERVER_READY } from './jobs'
import { site } from './site'

export { categories, getTool, tools, toolsForMime, typesForMime, type ToolDef }

export type ToolStatus = 'ready' | 'needs-server' | 'soon'

/**
 * ready        = runnable now (in the browser, or on the configured server)
 * needs-server = implemented on the server, but this build has no NEXT_PUBLIC_API_URL
 * soon         = not built yet
 */
export function toolStatus(tool: ToolDef): ToolStatus {
  if ((clientToolIds as readonly string[]).includes(tool.id)) return 'ready'
  if (SERVER_READY.has(tool.id)) return site.apiUrl ? 'ready' : 'needs-server'
  return 'soon'
}

export const runsInBrowser = (tool: ToolDef) => (clientToolIds as readonly string[]).includes(tool.id)

export const toolHref = (id: string) => `/tools/${id}/`

/** Accept attribute for a file input, from registry type ids. */
export function acceptFor(tool: ToolDef): string {
  const ext: Record<string, string> = {
    pdf: '.pdf',
    docx: '.doc,.docx,.odt,.rtf,.txt',
    pptx: '.ppt,.pptx,.odp',
    xlsx: '.xls,.xlsx,.ods,.csv',
    image: '.jpg,.jpeg,.png,.webp,.gif,.bmp,.heic,.heif,.tif,.tiff,.psd',
    html: '.html,.htm',
    svg: '.svg',
  }
  return tool.accepts.map((a) => ext[a]).filter(Boolean).join(',')
}

/** Desk suggestions: tools that accept every dropped file, ready ones first, popular order. */
const POPULAR = ['merge', 'compress', 'page-numbers', 'watermark', 'rotate', 'split', 'ocr', 'pdf-to-word', 'sign', 'compress-image', 'resize-image', 'jpg-to-pdf', 'remove-background', 'edit-image']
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
    html: 'text/html',
    htm: 'text/html',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
    bmp: 'image/bmp',
    svg: 'image/svg+xml',
    heic: 'image/heic',
    heif: 'image/heic',
    tif: 'image/tiff',
    tiff: 'image/tiff',
    psd: 'image/vnd.adobe.photoshop',
  }
  return map[ext] ?? 'application/octet-stream'
}
