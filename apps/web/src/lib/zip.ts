import { zipSync } from 'fflate'
import type { Output } from '@quire/pdf-client/types'

/** "Download all" for multi-file results. Files are already compressed, so store without deflate. */
export function zipOutputs(outputs: Output[]): Blob {
  const entries: Record<string, [Uint8Array, { level: 0 }]> = {}
  for (const o of outputs) {
    let name = o.name
    for (let n = 2; name in entries; n++) name = o.name.replace(/(\.[^.]+)?$/, `_${n}$1`)
    entries[name] = [o.bytes, { level: 0 }]
  }
  return new Blob([zipSync(entries) as BlobPart], { type: 'application/zip' })
}
