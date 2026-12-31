import { PDFHexString, PDFName, PDFSignature, PDFString, type PDFDocument } from 'pdf-lib'
import type * as Forge from 'node-forge'
import { loadPdf } from './load'
import { ToolError } from './types'

/**
 * Digital signatures (PAdES baseline B-B) made on this device: the private key never leaves it.
 * RSA certificates only, because that is what node-forge can read from a .p12 file.
 */
export type Certificate = ({ p12: Uint8Array; password: string } | { name: string }) & { reason?: string }

type Signer = { key: Forge.pki.rsa.PrivateKey; own: Forge.asn1.Asn1; chain: Forge.asn1.Asn1[]; name: string }

const load = async () => {
  const m = await import('node-forge')
  return ((m as unknown as { default?: typeof Forge }).default ?? m) as typeof Forge
}
const OID = {
  data: '1.2.840.113549.1.7.1',
  signedData: '1.2.840.113549.1.7.2',
  contentType: '1.2.840.113549.1.9.3',
  messageDigest: '1.2.840.113549.1.9.4',
  signingCertificateV2: '1.2.840.113549.1.9.16.2.47',
  sha256: '2.16.840.1.101.3.4.2.1',
  rsa: '1.2.840.113549.1.1.1',
}

function readP12(forge: typeof Forge, p12: Uint8Array, password: string): Signer {
  let store: Forge.pkcs12.Pkcs12Pfx
  let asn1: Forge.asn1.Asn1
  try {
    asn1 = forge.asn1.fromDer(forge.util.createBuffer(forge.util.binary.raw.encode(p12)))
  } catch {
    throw new ToolError('CERT_UNREADABLE')
  }
  try {
    store = forge.pkcs12.pkcs12FromAsn1(asn1, false, password)
  } catch (e) {
    throw new ToolError(/password|mac/i.test(String((e as Error).message)) ? 'WRONG_PASSWORD' : 'CERT_UNREADABLE')
  }
  const bags = store.safeContents.flatMap((c) => c.safeBags)
  const { keyBag, pkcs8ShroudedKeyBag, certBag } = forge.pki.oids
  const keyBags = bags.filter((b) => b.type === keyBag || b.type === pkcs8ShroudedKeyBag)
  if (!keyBags.length) throw new ToolError('CERT_NO_KEY')
  const key = keyBags.find((b) => b.key)?.key as Forge.pki.rsa.PrivateKey | undefined
  if (!key) throw new ToolError('CERT_NOT_RSA')

  const certs = bags.filter((b) => b.type === certBag)
  const mine = certs.find((b) => (b.cert?.publicKey as Forge.pki.rsa.PublicKey | undefined)?.n?.equals(key.n))?.cert
  if (!mine) throw new ToolError('CERT_NO_KEY')
  const now = new Date()
  if (now < mine.validity.notBefore || now > mine.validity.notAfter) throw new ToolError('CERT_EXPIRED')
  const asn = (b: Forge.pkcs12.Bag) => (b.cert ? forge.pki.certificateToAsn1(b.cert) : b.asn1)
  return {
    key,
    own: forge.pki.certificateToAsn1(mine),
    chain: certs.filter((b) => b.cert !== mine).map(asn),
    name: nameOf(forge, mine) || 'Unknown',
  }
}

function nameOf(forge: typeof Forge, cert: Forge.pki.Certificate): string {
  const value = (cert.subject.getField('CN') as { value?: string } | null)?.value ?? ''
  try {
    return forge.util.decodeUtf8(value)
  } catch {
    return value
  }
}

/** A new key and certificate for one signature. It proves the file is unchanged, not who signed it. */
async function selfSigned(forge: typeof Forge, name: string): Promise<Signer> {
  const pair = await new Promise<Forge.pki.rsa.KeyPair>((ok, fail) =>
    forge.pki.rsa.generateKeyPair({ bits: 2048 }, (e, p) => (e ? fail(e) : ok(p))),
  )
  const cert = forge.pki.createCertificate()
  cert.publicKey = pair.publicKey
  // a leading 0 to 7 keeps the number positive
  cert.serialNumber = `4${forge.util.bytesToHex(forge.random.getBytesSync(16)).slice(1)}`
  cert.validity.notBefore = new Date(Date.now() - 5 * 60_000) // clocks differ a little
  cert.validity.notAfter = new Date(Date.now() + 3 * 365 * 86_400_000)
  const who = [{ name: 'commonName', value: name, valueTagClass: forge.asn1.Type.UTF8 }]
  cert.setSubject(who as unknown as Forge.pki.CertificateField[])
  cert.setIssuer(who as unknown as Forge.pki.CertificateField[])
  cert.setExtensions([
    { name: 'basicConstraints', cA: false },
    { name: 'keyUsage', critical: true, digitalSignature: true, nonRepudiation: true },
  ])
  cert.sign(pair.privateKey, forge.md.sha256.create())
  return { key: pair.privateKey, own: forge.pki.certificateToAsn1(cert), chain: [], name }
}

/** CMS SignedData without the content. forge's own builder can't add the attribute PAdES needs. */
function cms(forge: typeof Forge, signer: Signer, digest: string): string {
  const { asn1 } = forge
  const { Class, Type } = asn1
  const node = (type: Forge.asn1.Type, value: Forge.asn1.Asn1[] | string) =>
    asn1.create(Class.UNIVERSAL, type, typeof value !== 'string', value)
  const seq = (...v: Forge.asn1.Asn1[]) => node(Type.SEQUENCE, v)
  const set = (...v: Forge.asn1.Asn1[]) => node(Type.SET, v)
  const oid = (id: string) => node(Type.OID, asn1.oidToDer(id).getBytes())
  const octets = (s: string) => node(Type.OCTETSTRING, s)
  const tagged = (n: number, v: Forge.asn1.Asn1[]) => asn1.create(Class.CONTEXT_SPECIFIC, n as Forge.asn1.Type, true, v)
  const der = (a: Forge.asn1.Asn1) => asn1.toDer(a).getBytes()
  const one = () => node(Type.INTEGER, asn1.integerToDer(1).getBytes())
  const sha256 = () => seq(oid(OID.sha256), node(Type.NULL, ''))

  const attributes = [
    seq(oid(OID.contentType), set(oid(OID.data))),
    seq(oid(OID.messageDigest), set(octets(digest))),
    // binds the signature to this exact certificate; SHA-256 is the default, so it is left out
    seq(oid(OID.signingCertificateV2), set(seq(seq(seq(octets(forge.md.sha256.create().update(der(signer.own)).digest().getBytes())))))),
  ].sort((a, b) => (der(a) < der(b) ? -1 : 1)) // DER wants sets in byte order

  const md = forge.md.sha256.create().update(der(set(...attributes)))
  const tbs = (signer.own.value as Forge.asn1.Asn1[])[0]!.value as Forge.asn1.Asn1[]
  const at = tbs[0]!.tagClass === Class.CONTEXT_SPECIFIC ? 1 : 0 // version is optional
  const signerInfo = seq(
    one(),
    seq(tbs[at + 2]!, tbs[at]!), // issuer, serial number
    sha256(),
    tagged(0, attributes),
    seq(oid(OID.rsa), node(Type.NULL, '')),
    octets(signer.key.sign(md)),
  )
  return der(
    seq(
      oid(OID.signedData),
      tagged(0, [seq(one(), set(sha256()), seq(oid(OID.data)), tagged(0, [signer.own, ...signer.chain]), set(signerInfo))]),
    ),
  )
}

const HOLE = 9_999_999_999
const latin1 = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0))

function lastIndexOf(haystack: Uint8Array, needle: Uint8Array): number {
  for (let i = haystack.length - needle.length; i >= 0; i--) {
    let k = 0
    while (k < needle.length && haystack[i + k] === needle[k]) k++
    if (k === needle.length) return i
  }
  return -1
}

/** Saving rewrites the file, which breaks a digital signature that is already there. */
export function isSealed(doc: PDFDocument): boolean {
  if (!doc.catalog.has(PDFName.of('AcroForm'))) return false
  return doc.getForm().getFields().some((f) => f instanceof PDFSignature && f.acroField.dict.has(PDFName.of('V')))
}

export async function signWithCertificate(bytes: ArrayBuffer, certificate: Certificate): Promise<Uint8Array> {
  const doc = await loadPdf(bytes)
  const fields = doc.getForm().getFields()
  if (isSealed(doc)) throw new ToolError('ALREADY_SIGNED')

  const forge = await load()
  if (!('p12' in certificate) && !certificate.name.trim()) throw new ToolError('CERT_NO_NAME')
  const signer = 'p12' in certificate ? readP12(forge, certificate.p12, certificate.password) : await selfSigned(forge, certificate.name.trim())
  const room = cms(forge, signer, '\0'.repeat(32)).length // same length for every document

  const { context } = doc
  const value = context.register(
    context.obj({
      Type: 'Sig',
      Filter: 'Adobe.PPKLite',
      SubFilter: 'ETSI.CAdES.detached',
      ByteRange: [0, HOLE, HOLE, HOLE],
      Contents: PDFHexString.of('0'.repeat(room * 2)),
      M: PDFString.fromDate(new Date()),
      Name: PDFHexString.fromText(signer.name),
      ...(certificate.reason?.trim() ? { Reason: PDFHexString.fromText(certificate.reason.trim()) } : {}),
    }),
  )
  const names = new Set(fields.map((f) => f.getName()))
  let n = 1
  while (names.has(`Signature${n}`)) n++
  const page = doc.getPage(0)
  const widget = context.register(
    context.obj({
      Type: 'Annot', Subtype: 'Widget', FT: 'Sig', T: PDFString.of(`Signature${n}`), V: value, P: page.ref,
      Rect: [0, 0, 0, 0], F: 132, // print, locked. The visible part is drawn on the page itself.
    }),
  )
  page.node.addAnnot(widget)
  const form = doc.catalog.getOrCreateAcroForm()
  form.addField(widget)
  form.dict.set(PDFName.of('SigFlags'), context.obj(3)) // has signatures, append only

  doc.setProducer('Quire')
  // the signature has to be a plain object in the file, not packed into an object stream
  const out = await doc.save({ useObjectStreams: false, updateFieldAppearances: false })

  const hole = latin1(`[ 0 ${HOLE} ${HOLE} ${HOLE} ]`)
  const range = lastIndexOf(out, hole)
  const contents = lastIndexOf(out, latin1(`<${'0'.repeat(room * 2)}>`))
  if (range < 0 || contents < 0) throw new ToolError('ENGINE_FAILED', 'signature placeholder not found')
  const end = contents + room * 2 + 2
  out.set(latin1(`[ 0 ${contents} ${end} ${out.length - end} ]`.padEnd(hole.length)), range)

  const signed = new Uint8Array(contents + out.length - end)
  signed.set(out.subarray(0, contents))
  signed.set(out.subarray(end), contents)
  const signature = cms(forge, signer, await sha256(forge, signed))
  if (signature.length !== room) throw new ToolError('ENGINE_FAILED', 'signature changed size')
  out.set(latin1(forge.util.bytesToHex(signature)), contents + 1)
  return out
}

async function sha256(forge: typeof Forge, data: Uint8Array): Promise<string> {
  // the browser's own hashing is much faster, but only exists on https pages
  if (globalThis.crypto?.subtle) {
    return forge.util.binary.raw.encode(new Uint8Array(await crypto.subtle.digest('SHA-256', data as BufferSource)))
  }
  const md = forge.md.sha256.create()
  for (let i = 0; i < data.length; i += 65_536) md.update(forge.util.binary.raw.encode(data.subarray(i, i + 65_536)))
  return md.digest().getBytes()
}
