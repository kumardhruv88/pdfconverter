import { PDFDocument, StandardFonts } from 'pdf-lib'
import { expect, it } from 'vitest'
import { parseRequest, REQUEST_KEY, waitingFor, type SignRequest } from '../sign-request'
import { sign } from './overlay'
import { split } from './split'

const place = { x: 0.1, y: 0.8, w: 0.3, h: 0.05 }
const request: SignRequest = {
  v: 1,
  message: 'Bitte unterschreiben – धन्यवाद',
  signers: [{ name: 'Asha' }, { name: 'Ravi' }],
  places: [
    { page: 1, kind: 'signature', signer: 0, ...place },
    { page: 1, kind: 'date', signer: 0, ...place, x: 0.5 },
    { page: 2, kind: 'signature', signer: 1, ...place },
  ],
}
const items = [{ page: 1, ...place, type: 'text' as const, text: 'Asha', size: 14, color: '#111111' }]
const noop = () => {}

async function blank() {
  const doc = await PDFDocument.create()
  await doc.embedFont(StandardFonts.Helvetica)
  doc.addPage([300, 300])
  doc.addPage([300, 300])
  return toInput(await doc.save())
}
const toInput = (bytes: Uint8Array) => [{ name: 'deal.pdf', bytes: bytes.slice().buffer as ArrayBuffer }]
const info = async (bytes: Uint8Array) => {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false })
  const dict = doc.context.lookup(doc.context.trailerInfo.Info) as unknown as { entries(): [{ decodeText(): string }, { decodeText(): string }][] }
  return new Map(dict.entries().map(([k, v]) => [k.decodeText(), v.decodeText()]))
}
const read = async (bytes: Uint8Array) => parseRequest((await info(bytes)).get(REQUEST_KEY))
const prepared = async (r: SignRequest = request) => (await sign.run(await blank(), { request: r }, noop))[0]!

it('goes round in the file until everyone has signed', async () => {
  const first = await prepared()
  expect(first.name).toBe('deal_to-sign.pdf')
  expect(await read(first.bytes)).toEqual(request)

  const [second] = await sign.run(toInput(first.bytes), { items, answer: { signer: 0, filled: [0, 1] } }, noop)
  expect(waitingFor((await read(second!.bytes))!)).toEqual(['Ravi'])

  const [last] = await sign.run(toInput(second!.bytes), { items, answer: { signer: 1, filled: [2] } }, noop)
  expect((await info(last!.bytes)).has(REQUEST_KEY)).toBe(false) // the names do not stay behind
})

it('is not answered twice, halfway, or by someone who is not asked', async () => {
  const file = toInput((await prepared()).bytes)
  await expect(sign.run(file, { items, answer: { signer: 0, filled: [0] } }, noop)).rejects.toMatchObject({ code: 'PLACES_LEFT' })
  await expect(sign.run(file, { items, answer: { signer: 7, filled: [] } }, noop)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
  const [once] = await sign.run(file, { items, answer: { signer: 0, filled: [0, 1] } }, noop)
  await expect(sign.run(toInput(once!.bytes), { items, answer: { signer: 0, filled: [0, 1] } }, noop)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
})

it('cannot be sealed before the last signature', async () => {
  const certificate = { name: 'Asha', reason: '' }
  const file = toInput((await prepared()).bytes)
  await expect(sign.run(file, { items, certificate, answer: { signer: 0, filled: [0, 1] } }, noop)).rejects.toMatchObject({ code: 'SIGNERS_LEFT' })
  const [half] = await sign.run(file, { items, answer: { signer: 0, filled: [0, 1] } }, noop)
  const [sealed] = await sign.run(toInput(half!.bytes), { items, certificate, answer: { signer: 1, filled: [2] } }, noop)
  await expect(sign.run(toInput(sealed!.bytes), { request }, noop)).rejects.toMatchObject({ code: 'ALREADY_SIGNED' })
})

it('needs a signature from everyone, on pages that exist', async () => {
  await expect(prepared({ ...request, places: request.places.slice(0, 2) })).rejects.toMatchObject({ code: 'REQUEST_INCOMPLETE' })
  await expect(prepared({ ...request, places: request.places.map((p) => ({ ...p, page: 3 })) })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
})

it('does not follow single pages into another file', async () => {
  const [out] = await split.run(toInput((await prepared()).bytes), { mode: 'extract', ranges: '1' }, noop)
  expect((await info(out!.bytes)).has(REQUEST_KEY)).toBe(false)
})
