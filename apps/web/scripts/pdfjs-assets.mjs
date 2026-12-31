// Runs before `next dev` and `next build`: puts the files PDF.js loads while reading a PDF into public/pdfjs.
// Without them scans in fax or JPEG 2000 format stay blank and Chinese, Japanese or Korean text is missing.
import { cpSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const from = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'))
rmSync('public/pdfjs', { recursive: true, force: true })
for (const folder of ['wasm', 'cmaps', 'standard_fonts', 'iccs']) {
  cpSync(join(from, folder), join('public/pdfjs', folder), { recursive: true, filter: (f) => !f.endsWith('_nowasm_fallback.js') })
}

// The library that finds faces and objects in pictures (src/lib/image/vision.ts). Its models are in public/vision/models.
const vision = dirname(createRequire(import.meta.url).resolve('@mediapipe/tasks-vision'))
rmSync('public/vision/wasm', { recursive: true, force: true })
cpSync(join(vision, 'wasm'), 'public/vision/wasm', { recursive: true })

// iPhone photos (src/lib/image/other-types.ts)
const heif = dirname(createRequire(import.meta.url).resolve('libheif-js/package.json'))
cpSync(join(heif, 'libheif-wasm/libheif-bundle.mjs'), 'public/vision/libheif.mjs')
cpSync(join(heif, 'libheif-wasm/LICENSE'), 'public/vision/libheif.LICENSE.txt')
