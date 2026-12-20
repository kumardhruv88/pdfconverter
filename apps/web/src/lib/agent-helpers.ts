import { fileTypes } from '@quire/tool-registry'

export { getTool } from '@quire/tool-registry'
export { guessMime, toolHref } from './tools'

/** Registry type ids for a MIME type, e.g. application/pdf -> ["pdf"]. */
export const typesFor = (mime: string) =>
  Object.entries(fileTypes)
    .filter(([, mimes]) => mimes.includes(mime))
    .map(([id]) => id)
