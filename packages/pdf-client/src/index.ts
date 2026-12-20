import { merge } from './tools/merge'
import { pageNumbers } from './tools/page-numbers'
import { rotate } from './tools/rotate'
import { watermark } from './tools/watermark'
import type { ClientTool } from './types'

export * from './types'
export { parsePageRange } from './pages'

/** Client-side tools by registry id. Runs inside a Web Worker (see worker.ts). */
export const clientTools: Record<string, ClientTool<any>> = {
  merge,
  rotate,
  'page-numbers': pageNumbers,
  watermark,
}
