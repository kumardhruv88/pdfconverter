import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFString, decodePDFRawStream, degrees, type PDFPage } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { merge } from './tools/merge'
import { organize } from './tools/organize'
import { split } from './tools/split'

const N = (s: string) => PDFName.of(s)
const noop = () => {}
const file = async (doc: PDFDocument, name = 'a.pdf') => ({ name, bytes: (await doc.save()).slice().buffer as ArrayBuffer })

/** Everything stored in the file, unpacked: also what no viewer shows. */
async function everything(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes)
  return doc.context
    .enumerateIndirectObjects()
    .map(([, o]) => (o instanceof PDFRawStream ? o.dict.toString() + new TextDecoder('latin1').decode(decodePDFRawStream(o).decode()) : o.toString()))
    .join('\n')
}
const hex = (s: string) => [...s].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('').toUpperCase()
const pageCount = (all: string) => all.match(/\/Type \/Page\b(?!s)/g)?.length

function link(doc: PDFDocument, from: PDFPage, target: object) {
  const annot = doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 50, 50], P: from.ref, ...target } as never)
  from.node.addAnnot(doc.context.register(annot))
}

/** Three pages; page 1 links to pages 2 and 3, one text field has a widget on pages 1 and 2, page 2 has a secret one. */
async function sample() {
  const doc = await PDFDocument.create()
  const pages = [1, 2, 3].map((n) => {
    const page = doc.addPage([300, 300])
    page.drawText(`page-${n}-text`, { x: 20, y: 200 })
    return page
  }) as [PDFPage, PDFPage, PDFPage]
  link(doc, pages[0], { Dest: [pages[1].ref, 'Fit'] })
  link(doc, pages[0], { A: { S: 'GoTo', D: PDFString.of('three') } })
  link(doc, pages[0], { A: { S: 'URI', URI: PDFString.of('https://example.org') } })
  doc.catalog.set(N('Names'), doc.context.obj({ Dests: { Names: [PDFString.of('three'), { D: [pages[2].ref, 'Fit'] }] } } as never))
  const form = doc.getForm()
  const name = form.createTextField('name')
  name.addToPage(pages[0])
  name.addToPage(pages[1])
  name.setText('Asha')
  const secret = form.createTextField('salary')
  secret.addToPage(pages[1])
  secret.setText('99000')
  doc.setTitle('My report')
  doc.setAuthor('A. Writer')
  return doc
}
const linkCount = (page: PDFPage) => {
  const annots = page.node.Annots()
  if (!annots) return 0
  return [...Array(annots.size()).keys()].filter((i) => annots.lookup(i, PDFDict).lookup(N('Subtype')) === N('Link')).length
}

describe('pages that were left out', () => {
  it('are gone from the file, with their fields', async () => {
    const f = await file(await sample())
    for (const [out] of [
      await organize.run([f], { order: [1, 3] }, noop),
      await split.run([f], { mode: 'extract', ranges: '1,3' }, noop),
    ]) {
      const all = await everything(out!.bytes)
      expect(all).toContain(hex('page-1-text'))
      expect(all).not.toContain(hex('page-2-text'))
      expect(all).not.toMatch(/salary|99000/)
      expect(all).not.toContain(hex('99000'))
      expect(pageCount(all)).toBe(2)
    }
  })

  it('leave no pictures behind in a dictionary shared by all pages', async () => {
    const doc = await PDFDocument.create()
    const picture = (data: string) => doc.context.register(doc.context.stream(data, { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1 }))
    const shared = doc.context.register(doc.context.obj({ XObject: { Im1: picture('public'), Im2: picture('private') } }))
    for (const n of [1, 2]) {
      const page = doc.addPage([100, 100])
      page.node.set(N('Resources'), shared)
      page.node.set(N('Contents'), doc.context.register(doc.context.stream(`q /Im${n} Do Q`)))
    }
    const [out] = await split.run([await file(doc)], { mode: 'extract', ranges: '1' }, noop)
    const all = await everything(out!.bytes)
    expect(all).toContain('public')
    expect(all).not.toContain('private')
  })
})

describe('copied pages', () => {
  it('keep links between them and drop links to missing pages', async () => {
    const [out] = await organize.run([await file(await sample())], { order: [3, 1] }, noop)
    const doc = await PDFDocument.load(out!.bytes)
    const page = doc.getPage(1)
    expect(linkCount(page)).toBe(2) // page 3 and the web address
    expect(await everything(out!.bytes)).toContain(`[ ${doc.getPage(0).ref} /Fit ]`)
  })

  it('keep the form, the title and the author', async () => {
    const [out] = await organize.run([await file(await sample())], { order: [2, 1, 3] }, noop)
    const doc = await PDFDocument.load(out!.bytes)
    expect(doc.getTitle()).toBe('My report')
    expect(doc.getAuthor()).toBe('A. Writer')
    const form = doc.getForm()
    expect(form.getFields().map((f) => f.getName()).sort()).toEqual(['name', 'salary'])
    expect(form.getTextField('name').getText()).toBe('Asha')
    expect(form.getTextField('name').acroField.getWidgets()).toHaveLength(2)
  })

  it('repeated in one document get fields of their own', async () => {
    const [out] = await organize.run([await file(await sample())], { order: [1, 1] }, noop)
    const doc = await PDFDocument.load(out!.bytes)
    const fields = doc.getForm().getFields()
    expect(fields.map((f) => f.getName())).toEqual(['name', 'name_2'])
    expect(fields.map((f) => f.acroField.getWidgets().length)).toEqual([1, 1])
    expect(new Set(fields.map((f) => f.acroField.getWidgets()[0]!.P()?.toString())).size).toBe(2)
    expect(pageCount(await everything(out!.bytes))).toBe(2)
  })

  it('merge two forms with the same field names', async () => {
    const [out] = await merge.run([await file(await sample()), await file(await sample(), 'b.pdf')], {}, noop)
    const doc = await PDFDocument.load(out!.bytes)
    expect(doc.getForm().getFields().map((f) => f.getName())).toEqual(['name', 'salary', 'name_2', 'salary_2'])
    expect(linkCount(doc.getPage(3))).toBe(3)
    expect(pageCount(await everything(out!.bytes))).toBe(6)
  })

  it('keep inherited size and rotation, and the layers that are switched off', async () => {
    const src = await PDFDocument.create()
    const page = src.addPage([200, 100])
    page.setRotation(degrees(90))
    const parent = page.node.Parent()!
    for (const key of ['MediaBox', 'Rotate']) {
      parent.set(N(key), page.node.get(N(key))!)
      page.node.delete(N(key))
    }
    const layer = src.context.register(src.context.obj({ Type: 'OCG', Name: PDFString.of('Draft') }))
    src.catalog.set(N('OCProperties'), src.context.obj({ OCGs: [layer], D: { OFF: [layer] } }))
    const f = await file(src)
    const [out] = await merge.run([f, f], {}, noop)
    const doc = await PDFDocument.load(out!.bytes)
    expect(doc.getPage(1).getSize()).toEqual({ width: 200, height: 100 })
    expect(doc.getPage(1).getRotation().angle).toBe(90)
    const off = doc.catalog.lookup(N('OCProperties'), PDFDict).lookup(N('D'), PDFDict).lookup(N('OFF')) as { size(): number } | undefined
    expect(off?.size()).toBe(2)
  })
})

type Mark = { title: string; dest?: object; a?: object; open?: boolean; kids?: Mark[] }

function addBookmarks(doc: PDFDocument, marks: Mark[]) {
  const add = (list: Mark[], parent: PDFDict, parentRef: PDFRef) => {
    let last: PDFRef | undefined
    for (const m of list) {
      const dict = doc.context.obj({ Title: PDFHexString.fromText(m.title), Parent: parentRef } as never) as unknown as PDFDict
      const ref = doc.context.register(dict)
      if (m.dest) dict.set(N('Dest'), doc.context.obj(m.dest as never))
      if (m.a) dict.set(N('A'), doc.context.obj(m.a as never))
      if (last) doc.context.lookup(last, PDFDict).set(N('Next'), ref)
      else parent.set(N('First'), ref)
      parent.set(N('Last'), (last = ref))
      if (m.kids) {
        add(m.kids, dict, ref)
        dict.set(N('Count'), PDFNumber.of(m.open ? m.kids.length : -m.kids.length))
      }
    }
  }
  const root = PDFDict.withContext(doc.context)
  const ref = doc.context.register(root)
  add(marks, root, ref)
  doc.catalog.set(N('Outlines'), ref)
}

/** The bookmarks as "title>page" lines, indented by level; checks the links between them on the way. */
function readBookmarks(doc: PDFDocument): string[] {
  const refs = doc.getPages().map((p) => p.ref)
  const lines: string[] = []
  const walk = (parentRef: PDFRef, indent: string) => {
    const parent = doc.context.lookup(parentRef, PDFDict)
    let prev: PDFRef | undefined
    for (let ref = parent.get(N('First')) as PDFRef | undefined; ref; ) {
      const d = doc.context.lookup(ref, PDFDict)
      expect(d.get(N('Parent'))).toBe(parentRef)
      expect(d.get(N('Prev'))).toBe(prev)
      const dest = d.lookupMaybe(N('Dest'), PDFArray)
      lines.push(`${indent}${d.lookup(N('Title'), PDFHexString).decodeText()}${dest ? `>${refs.indexOf(dest.get(0) as PDFRef) + 1}` : ''}`)
      if (d.has(N('First'))) walk(ref, `${indent} `)
      prev = ref
      ref = d.get(N('Next')) as PDFRef | undefined
    }
    expect(parent.get(N('Last'))).toBe(prev)
  }
  const root = doc.catalog.get(N('Outlines'))
  if (root instanceof PDFRef) walk(root, '')
  return lines
}

async function bookmarked() {
  const doc = await sample()
  const [p1, p2, p3] = doc.getPages().map((p) => p.ref)
  addBookmarks(doc, [
    { title: 'Introduction', dest: [p1, 'Fit'] },
    { title: 'Hidden chapter', dest: [p2, 'XYZ', 0, 200, null], open: true, kids: [{ title: 'Übersicht', dest: PDFString.of('three') }] },
    { title: 'Heading', kids: [{ title: 'By action', a: { S: 'GoTo', D: [p3, 'Fit'] } }, { title: 'Gone', dest: [p2, 'Fit'] }] },
    { title: 'Website', a: { S: 'URI', URI: PDFString.of('https://example.org') } },
  ])
  return doc
}

describe('bookmarks', () => {
  it('follow the pages when they are put in a new order', async () => {
    const [out] = await organize.run([await file(await bookmarked())], { order: [3, 0, 1, 2] }, noop)
    const doc = await PDFDocument.load(out!.bytes)
    expect(readBookmarks(doc)).toEqual(['Introduction>3', 'Hidden chapter>4', ' Übersicht>1', 'Heading', ' By action>1', ' Gone>4', 'Website'])
    // four at the top and the one below the open chapter
    expect(doc.catalog.lookup(N('Outlines'), PDFDict).lookup(N('Count'), PDFNumber).asNumber()).toBe(5)
  })

  it('to pages that were left out are gone, the ones below move up', async () => {
    const [out] = await split.run([await file(await bookmarked())], { mode: 'extract', ranges: '1,3' }, noop)
    expect(readBookmarks(await PDFDocument.load(out!.bytes))).toEqual(['Introduction>1', 'Übersicht>2', 'Heading', ' By action>2'])
    expect(await everything(out!.bytes)).not.toContain(PDFHexString.fromText('Hidden chapter').asString())
  })

  it('leave no empty list when nothing is left', async () => {
    const doc = await sample()
    addBookmarks(doc, [{ title: 'Second', dest: [doc.getPage(1).ref, 'Fit'] }])
    const [out] = await split.run([await file(doc)], { mode: 'extract', ranges: '1' }, noop)
    expect((await PDFDocument.load(out!.bytes)).catalog.has(N('Outlines'))).toBe(false)
  })

  it('of merged files follow each other', async () => {
    const [out] = await merge.run([await file(await bookmarked()), await file(await sample()), await file(await bookmarked())], {}, noop)
    const doc = await PDFDocument.load(out!.bytes)
    const lines = readBookmarks(doc)
    expect(lines).toHaveLength(14)
    expect(lines.slice(7, 10)).toEqual(['Introduction>7', 'Hidden chapter>8', ' Übersicht>9'])
    expect(doc.catalog.lookup(N('Outlines'), PDFDict).lookup(N('Count'), PDFNumber).asNumber()).toBe(10)
  })

  it('that run in a circle do not hang', async () => {
    const doc = await sample()
    addBookmarks(doc, [{ title: 'A', dest: [doc.getPage(0).ref, 'Fit'] }])
    const item = doc.catalog.lookup(N('Outlines'), PDFDict).get(N('First')) as PDFRef
    doc.context.lookup(item, PDFDict).set(N('Next'), item)
    doc.context.lookup(item, PDFDict).set(N('First'), item)
    const [out] = await organize.run([await file(doc)], {}, noop)
    expect(readBookmarks(await PDFDocument.load(out!.bytes))).toEqual(['A>1'])
  })
})
