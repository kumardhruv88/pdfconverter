import { crop } from './tools/crop'
import { forms } from './tools/forms'
import { jpgToPdf } from './tools/jpg-to-pdf'
import { merge } from './tools/merge'
import { organize } from './tools/organize'
import { edit, sign } from './tools/overlay'
import { pageNumbers } from './tools/page-numbers'
import { rotate } from './tools/rotate'
import { split } from './tools/split'
import { watermark } from './tools/watermark'
import type { ClientTool } from './types'

export * from './types'
export type { Item } from './tools/overlay'
export { parsePageRange } from './pages'
export { splitGroups } from './tools/split'

/** Client-side tools by registry id. Runs inside a Web Worker (see worker.ts). */
export const clientTools: Record<string, ClientTool<any>> = {
  merge,
  split,
  organize,
  rotate,
  'jpg-to-pdf': jpgToPdf,
  'page-numbers': pageNumbers,
  watermark,
  crop,
  edit,
  sign,
  forms,
}
