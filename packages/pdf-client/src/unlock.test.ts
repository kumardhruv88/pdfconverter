import { PDFDocument as ForkDocument } from '@cantoo/pdf-lib'
import * as Comlink from 'comlink'
import { afterAll, describe, expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { pdfApi, type PdfApi } from './api'
import { fromWorker } from './boundary'
import { clientTools } from './index'
import { isLocked, unlockPdf } from './unlock'

async function makePdf(password?: { userPassword?: string; ownerPassword: string }): Promise<ArrayBuffer> {
  const doc = await ForkDocument.create() // pdf-lib can't encrypt
  doc.setTitle('My title')
  doc.addPage([200, 300])
  doc.addPage([200, 300])
  if (password) doc.encrypt(password)
  const bytes = await doc.save()
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}
const locked = () => makePdf({ userPassword: 'open sesame', ownerPassword: 'owner' })

describe('unlockPdf', () => {
  it('detects locked files', async () => {
    expect(await isLocked(await makePdf())).toBe(false)
    expect(await isLocked(await locked())).toBe(true)
  })

  it('removes the encryption with the right password', async () => {
    const out = await unlockPdf(await locked(), 'open sesame')
    const doc = await PDFDocument.load(out) // throws if still encrypted
    expect(doc.getPageCount()).toBe(2)
    expect(doc.getTitle()).toBe('My title')
  })

  it('gives later tools a clean file: edits survive the next load', async () => {
    const plain = await unlockPdf(await locked(), 'open sesame')
    const input = (b: Uint8Array) => [{ name: 'a.pdf', bytes: b.slice().buffer as ArrayBuffer }]
    const [once] = await clientTools.rotate!.run(input(plain), { angle: 90 }, () => {})
    const [twice] = await clientTools.rotate!.run(input(once!.bytes), { angle: 90 }, () => {})
    expect((await PDFDocument.load(twice!.bytes)).getPage(0).getRotation().angle).toBe(180)
  })

  it('rejects a wrong password', async () => {
    await expect(unlockPdf(await locked(), 'nope')).rejects.toMatchObject({ code: 'WRONG_PASSWORD' })
    await expect(unlockPdf(await locked(), '')).rejects.toMatchObject({ code: 'WRONG_PASSWORD' })
  })
})

describe('error codes across the worker boundary', () => {
  const { port1, port2 } = new MessageChannel()
  Comlink.expose(pdfApi, port1 as unknown as Comlink.Endpoint)
  const remote = Comlink.wrap<PdfApi>(port2 as unknown as Comlink.Endpoint)
  afterAll(() => {
    port1.close()
    port2.close()
  })

  it('keeps PDF_ENCRYPTED and WRONG_PASSWORD', async () => {
    const files = [{ name: 'a.pdf', bytes: await locked() }]
    const run = fromWorker(remote.run('rotate', files, { angle: 90 }, Comlink.proxy(() => {})))
    await expect(run).rejects.toMatchObject({ code: 'PDF_ENCRYPTED' })
    await expect(fromWorker(remote.unlock(await locked(), 'nope'))).rejects.toMatchObject({ code: 'WRONG_PASSWORD' })
  })

  it('returns an unlocked copy', async () => {
    const out = await fromWorker(remote.unlock(await locked(), 'open sesame'))
    expect(await isLocked(out.buffer as ArrayBuffer)).toBe(false)
  })
})
