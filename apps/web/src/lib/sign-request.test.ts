import { clientTools } from '@quire/pdf-client'
import type { SignRequest } from '@quire/pdf-client/sign-request'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { expect, it } from 'vitest'
import { hintsFor } from './inspect'
import { requestFromInfo } from './sign-places'

/** One empty page, written by hand so that this package needs no PDF writer of its own. */
const EMPTY = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj
trailer<</Root 1 0 R/Size 4>>
%%EOF`

it('pdf.js reads the request that the Sign tool wrote', async () => {
  const request: SignRequest = {
    v: 1,
    message: 'कृपया हस्ताक्षर करें (by Friday)',
    signers: [{ name: 'आशा' }],
    places: [{ page: 1, kind: 'signature', signer: 0, x: 0.1, y: 0.8, w: 0.3, h: 0.05 }],
  }
  const bytes = new TextEncoder().encode(EMPTY).buffer as ArrayBuffer
  const [out] = await clientTools.sign!.run([{ name: 'a.pdf', bytes }], { request }, () => {})
  const doc = await getDocument({ data: out!.bytes.slice() }).promise
  const { info } = await doc.getMetadata()
  expect(requestFromInfo(info)).toEqual(request)
  await doc.loadingTask.destroy()
})

it('the desk points to Sign first', () => {
  expect(hintsFor({ pages: 2, textRatio: 1, encrypted: false, hasForms: true, sizeMb: 1, toSign: true })[0]?.tool).toBe('sign')
})
