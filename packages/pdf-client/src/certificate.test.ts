import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import forge from 'node-forge'
import { PDFDocument } from 'pdf-lib'
import { beforeAll, describe, expect, it } from 'vitest'
import { signWithCertificate } from './certificate'
import { sign } from './tools/overlay'

const buffer = (b: Uint8Array) => b.slice().buffer as ArrayBuffer
let pdf: ArrayBuffer
let keys: forge.pki.rsa.KeyPair

beforeAll(async () => {
  const doc = await PDFDocument.create()
  doc.addPage([300, 300]).drawText('Contract')
  doc.getForm().createTextField('Signature1') // the name we would pick first
  pdf = buffer(await doc.save())
  keys = forge.pki.rsa.generateKeyPair(2048)
})

function p12(password: string, days = 30): Uint8Array {
  const cert = forge.pki.createCertificate()
  cert.publicKey = keys.publicKey
  cert.serialNumber = '01'
  cert.validity.notBefore = new Date(Date.now() - 90 * 86_400_000)
  cert.validity.notAfter = new Date(Date.now() + days * 86_400_000)
  cert.setSubject([{ name: 'commonName', value: 'Asha Rao' }])
  cert.setIssuer([{ name: 'commonName', value: 'Test CA' }])
  cert.sign(keys.privateKey, forge.md.sha256.create())
  const asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], password, { algorithm: 'aes256' })
  return new Uint8Array(forge.util.binary.raw.decode(forge.asn1.toDer(asn1).getBytes()))
}

/** What a PDF reader does first: cut the file as /ByteRange says and take the signature out of the gap. */
function parts(out: Uint8Array) {
  const text = new TextDecoder('latin1').decode(out)
  const [a, b, c, d] = /\/ByteRange \[ (\d+) (\d+) (\d+) (\d+) \]/.exec(text)!.slice(1).map(Number) as [number, number, number, number]
  expect([a, c + d]).toEqual([0, out.length])
  expect(text[b] + text[c - 1]!).toBe('<>')
  return { signed: Buffer.concat([out.subarray(a, b), out.subarray(c, c + d)]), signature: Buffer.from(text.slice(b + 1, c - 1), 'hex') }
}

const hasOpenssl = spawnSync('openssl', ['version']).status === 0

function opensslAccepts(signed: Buffer, signature: Buffer): boolean {
  const dir = mkdtempSync(join(tmpdir(), 'quire-sig-'))
  try {
    writeFileSync(join(dir, 'data'), signed)
    writeFileSync(join(dir, 'sig'), signature)
    // -noverify: the certificate has no trusted issuer here. The signature itself is checked.
    const args = ['cms', '-verify', '-binary', '-inform', 'DER', '-in', 'sig', '-content', 'data', '-noverify', '-out', 'out']
    return spawnSync('openssl', args, { cwd: dir }).status === 0
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('signWithCertificate', () => {
  it('signs with a .p12 file', async () => {
    const out = await signWithCertificate(pdf, { p12: p12('pässword'), password: 'pässword', reason: 'मंज़ूर' })
    const doc = await PDFDocument.load(out)
    expect(doc.getForm().getFields().map((f) => f.getName())).toEqual(['Signature1', 'Signature2'])
    const { signature } = parts(out)
    expect(signature.includes('Asha Rao')).toBe(true)
  })

  it.skipIf(!hasOpenssl)('is accepted by OpenSSL, until one byte changes', async () => {
    for (const certificate of [{ p12: p12('x'), password: 'x' }, { name: 'आशा Rao' }]) {
      const { signed, signature } = parts(await signWithCertificate(pdf, certificate))
      expect(opensslAccepts(signed, signature)).toBe(true)
      signed[200]! ^= 1
      expect(opensslAccepts(signed, signature)).toBe(false)
    }
  }, 30_000)

  it('writes names in any script', async () => {
    const { signature } = parts(await signWithCertificate(pdf, { name: 'आशा Rao' }))
    expect(signature.includes(Buffer.from('आशा Rao', 'utf8'))).toBe(true)
  }, 30_000)

  it('explains what is wrong with a certificate', async () => {
    const attempt = (c: Parameters<typeof signWithCertificate>[1]) => signWithCertificate(pdf, c)
    await expect(attempt({ p12: p12('x'), password: 'y' })).rejects.toMatchObject({ code: 'WRONG_PASSWORD' })
    await expect(attempt({ p12: p12('x', -1), password: 'x' })).rejects.toMatchObject({ code: 'CERT_EXPIRED' })
    await expect(attempt({ p12: new Uint8Array([1, 2, 3]), password: '' })).rejects.toMatchObject({ code: 'CERT_UNREADABLE' })
    await expect(attempt({ name: ' ' })).rejects.toMatchObject({ code: 'CERT_NO_NAME' })
  })

  it('does not break a signature that is already there', async () => {
    const once = await signWithCertificate(pdf, { p12: p12('x'), password: 'x' })
    await expect(signWithCertificate(buffer(once), { p12: p12('x'), password: 'x' })).rejects.toMatchObject({ code: 'ALREADY_SIGNED' })
  })

  it('works from the Sign tool, with and without something visible', async () => {
    const certificate = { p12: p12('x'), password: 'x' }
    const files = () => [{ name: 'a.pdf', bytes: pdf.slice(0) }]
    const seen = { type: 'text', page: 1, x: 0.1, y: 0.1, w: 0.3, h: 0.1, text: 'Asha', size: 12, color: '#000000' } as const
    for (const items of [[], [seen]]) {
      const [out] = await sign.run(files(), { items, certificate }, () => {})
      expect(out!.name).toBe('a_signed.pdf')
      parts(out!.bytes)
    }
    await expect(sign.run(files(), {}, () => {})).rejects.toMatchObject({ code: 'NOTHING_PLACED' })
  })
})
