import {
  decodePDFRawStream, PDFArray, PDFCatalog, PDFDict, PDFHexString, PDFName, PDFNull, PDFNumber, PDFPage, PDFPageLeaf, PDFPageTree,
  PDFRawStream, PDFRef, PDFStream, PDFString, type PDFDocument, type PDFObject,
} from 'pdf-lib'

const N = (s: string) => PDFName.of(s)
const INHERITED = ['Resources', 'MediaBox', 'CropBox', 'Rotate']
const INFO = ['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'CreationDate']
/** Layers: every list of a merged file is appended to the first one's. */
const LAYER_LISTS = ['ON', 'OFF', 'Order', 'Locked', 'RBGroups', 'AS']

const text = (o: PDFObject | undefined) => (o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : undefined)

/** Deeper than any real table of contents; keeps broken files from exhausting the stack. */
const MAX_DEPTH = 64

type Bookmark = { title: PDFObject; look: [PDFName, PDFObject][]; goes: [PDFName, PDFObject] | null; open: boolean; kids: Bookmark[] }

/** Follows /Parent for values that fields inherit. */
function inherited(dict: PDFDict, key: string): PDFObject | undefined {
  let at: PDFDict | undefined = dict
  for (let i = 0; at && i < 32; i++) {
    const value = at.lookup(N(key))
    if (value) return value
    at = at.lookupMaybe(N('Parent'), PDFDict)
  }
  return undefined
}

/**
 * Copies pages into another document and nothing else. pdf-lib's own copyPages follows links and form
 * fields into the pages that were left out and stores those too, invisible but readable: pages a person
 * removed must be gone. Links and form fields between the copied pages keep working.
 */
class Copier {
  private shared = new Map<PDFRef, PDFRef>()
  private pageRefs: PDFRef[]
  private pageMap = new Map<PDFRef, PDFRef>()
  private names: Map<string, PDFObject> | null = null

  constructor(private src: PDFDocument, private dst: PDFDocument) {
    this.pageRefs = src.getPages().map((p) => p.ref)
  }

  run(indices: number[]): PDFPage[] {
    for (const i of indices) {
      const ref = this.pageRefs[i]!
      if (!this.pageMap.has(ref)) this.pageMap.set(ref, this.dst.context.nextRef())
    }
    const first = new Pass(this, this.shared, this.pageMap)
    const done = new Set<number>()
    const passes: Pass[] = [first]
    const jobs = indices.map((i) => {
      let pass = first
      if (done.has(i)) {
        // a repeated page needs its own annotations and fields
        pass = new Pass(this, new Map(), new Map(this.pageMap).set(this.pageRefs[i]!, this.dst.context.nextRef()))
        passes.push(pass)
      }
      done.add(i)
      pass.keepAnnotations(this.src.getPage(i).node)
      return { i, pass }
    })
    const pages = jobs.map(({ i, pass }) => pass.page(this.src.getPage(i).node, this.pageRefs[i]!))
    passes.forEach((p) => p.flush())
    this.form(pages, first)
    this.layers(first)
    this.bookmarks(first)
    first.flush()
    return pages
  }

  get source() {
    return this.src
  }
  get target() {
    return this.dst
  }

  /** Streams are never changed: one copy serves every pass. */
  mapFor(object: PDFObject | undefined, own: Map<PDFRef, PDFRef>) {
    return object instanceof PDFStream ? this.shared : own
  }

  /** The explicit form ([page /Fit …]) of a link target, or undefined when it leads nowhere. */
  destination(value: PDFObject | undefined): PDFArray | undefined {
    let v = value instanceof PDFRef ? this.src.context.lookup(value) : value
    const name = v instanceof PDFName ? v.decodeText() : text(v)
    if (name !== undefined) v = this.namedDestinations().get(name)
    if (v instanceof PDFDict) v = v.lookup(N('D'))
    return v instanceof PDFArray && v.size() ? v : undefined
  }

  targetPage(dest: PDFArray): PDFRef | undefined {
    const page = dest.get(0)
    if (page instanceof PDFNumber) return this.pageRefs[page.asNumber()]
    return page instanceof PDFRef ? page : undefined
  }

  private namedDestinations() {
    if (this.names) return this.names
    const names = (this.names = new Map<string, PDFObject>())
    const { catalog } = this.src
    const old = catalog.lookup(N('Dests'))
    if (old instanceof PDFDict) for (const key of old.keys()) names.set(key.decodeText(), old.lookup(key)!)
    const tree = catalog.lookup(N('Names'))
    const todo = [tree instanceof PDFDict ? tree.lookup(N('Dests')) : undefined]
    const seen = new Set<PDFObject>()
    while (todo.length) {
      const node = todo.pop()
      if (!(node instanceof PDFDict) || seen.has(node)) continue
      seen.add(node)
      const kids = node.lookup(N('Kids'))
      if (kids instanceof PDFArray) for (let i = 0; i < kids.size(); i++) todo.push(kids.lookup(i))
      const pairs = node.lookup(N('Names'))
      if (pairs instanceof PDFArray) {
        for (let i = 0; i + 1 < pairs.size(); i += 2) {
          const key = text(pairs.lookup(i))
          const value = pairs.lookup(i + 1)
          if (key !== undefined && value) names.set(key, value)
        }
      }
    }
    return names
  }

  /** Adds the bookmarks that lead to copied pages after those already in the new document. */
  private bookmarks(pass: Pass) {
    const from = this.src.catalog.lookup(N('Outlines'))
    if (!(from instanceof PDFDict)) return
    const items = this.readBookmarks(from, pass, new Set([from]), 0)
    if (!items.length) return
    const { catalog, context } = this.dst
    let root = catalog.lookup(N('Outlines')) as PDFDict | undefined
    if (!root) catalog.set(N('Outlines'), context.register((root = context.obj({ Type: 'Outlines' }) as PDFDict)))
    const before = root.lookupMaybe(N('Count'), PDFNumber)?.asNumber() ?? 0
    const shown = this.writeBookmarks(items, root, catalog.get(N('Outlines')) as PDFRef)
    root.set(N('Count'), PDFNumber.of(before + shown))
    if (this.src.catalog.lookup(N('PageMode')) === N('UseOutlines')) catalog.set(N('PageMode'), N('UseOutlines'))
  }

  /**
   * A bookmark to a page that was left out goes too, since its title tells what was there; the ones
   * below it move up. Headings that lead nowhere stay while something is left below them.
   */
  private readBookmarks(parent: PDFDict, pass: Pass, seen: Set<PDFDict>, depth: number): Bookmark[] {
    const items: Bookmark[] = []
    if (depth > MAX_DEPTH) return items
    let at = parent.lookup(N('First'))
    while (at instanceof PDFDict && !seen.has(at)) {
      seen.add(at)
      const kids = this.readBookmarks(at, pass, seen, depth + 1)
      const action = at.lookup(N('A'))
      const kind = action instanceof PDFDict ? action.lookup(N('S')) : undefined
      const target = at.get(N('Dest')) ?? (action instanceof PDFDict && kind === N('GoTo') ? action.get(N('D')) : undefined)
      let goes: Bookmark['goes'] = null
      let keep = kids.length > 0
      if (target) {
        const dest = this.destination(target)
        const page = dest && this.targetPage(dest)
        const to = page && this.pageMap.get(page)
        keep = !!to
        if (dest && to) {
          const list = PDFArray.withContext(this.dst.context)
          list.push(to)
          for (let i = 1; i < dest.size(); i++) list.push(pass.value(dest.get(i)))
          goes = [N('Dest'), list]
        }
      } else if (action instanceof PDFDict && kind === N('URI') && this.pageMap.size === this.pageRefs.length) {
        // which page a web address belongs to is unknown: keep it only when every page is kept
        const uri = action.lookup(N('URI'))
        if (uri instanceof PDFString || uri instanceof PDFHexString) {
          goes = [N('A'), this.dst.context.obj({ S: 'URI', URI: uri })]
          keep = true
        }
      }
      if (keep) {
        const title = at.lookup(N('Title'))
        const count = at.lookup(N('Count'))
        const look = [N('C'), N('F')].flatMap((key): [PDFName, PDFObject][] => {
          const value = at instanceof PDFDict ? at.get(key) : undefined
          return value ? [[key, pass.value(value)]] : []
        })
        items.push({
          title: title instanceof PDFString || title instanceof PDFHexString ? title : PDFHexString.fromText(''),
          look, goes, kids, open: count instanceof PDFNumber && count.asNumber() > 0,
        })
      } else for (const kid of kids) items.push(kid)
      at = at.lookup(N('Next'))
    }
    return items
  }

  /** Returns how many lines a viewer shows below this parent. */
  private writeBookmarks(items: Bookmark[], parent: PDFDict, parentRef: PDFRef): number {
    const { context } = this.dst
    let shown = 0
    let last = parent.get(N('Last')) as PDFRef | undefined
    for (const item of items) {
      const dict = context.obj({ Title: item.title, Parent: parentRef }) as PDFDict
      const ref = context.register(dict)
      for (const [key, value] of item.goes ? [...item.look, item.goes] : item.look) dict.set(key, value)
      if (last) {
        dict.set(N('Prev'), last)
        context.lookup(last, PDFDict).set(N('Next'), ref)
      } else parent.set(N('First'), ref)
      last = ref
      shown++
      if (item.kids.length) {
        const below = this.writeBookmarks(item.kids, dict, ref)
        dict.set(N('Count'), PDFNumber.of(item.open ? below : -below))
        if (item.open) shown += below
      }
    }
    if (last) parent.set(N('Last'), last)
    return shown
  }

  /** Lists the copied fields in the new document's form, under names that are still free. */
  private form(pages: PDFPage[], pass: Pass) {
    const { context, catalog } = this.dst
    const roots = new Map<PDFRef, PDFDict>()
    for (const page of pages) {
      const annots = page.node.lookup(N('Annots'))
      if (!(annots instanceof PDFArray)) continue
      for (let i = 0; i < annots.size(); i++) {
        let ref = annots.get(i) as PDFRef
        const widget = annots.lookup(i)
        if (!(widget instanceof PDFDict) || widget.lookup(N('Subtype')) !== N('Widget') || !inherited(widget, 'FT')) continue
        let dict: PDFDict = widget
        for (let depth = 0; depth < 32; depth++) {
          const up: PDFObject | undefined = dict.get(N('Parent'))
          const parent: PDFObject | undefined = up instanceof PDFRef ? context.lookup(up) : undefined
          if (!(parent instanceof PDFDict)) break
          ref = up as PDFRef
          dict = parent
        }
        roots.set(ref, dict)
      }
    }
    if (!roots.size) return

    let form = catalog.lookup(N('AcroForm')) as PDFDict | undefined
    if (!form) catalog.set(N('AcroForm'), context.register((form = context.obj({ Fields: [] }) as PDFDict)))
    const fields = form.lookup(N('Fields'), PDFArray)
    const used = new Set<string>()
    for (let i = 0; i < fields.size(); i++) used.add(text((fields.lookup(i) as PDFDict).lookup(N('T'))) ?? '')

    const from = this.src.catalog.lookup(N('AcroForm'))
    const defaults = from instanceof PDFDict ? from : undefined
    for (const [ref, dict] of roots) {
      const name = text(dict.lookup(N('T')))
      if (name !== undefined) {
        let free = name
        for (let n = 2; used.has(free); n++) free = `${name}_${n}`
        used.add(free)
        if (free !== name) dict.set(N('T'), PDFHexString.fromText(free))
      }
      // these came from the old form's defaults; the new form may have others
      for (const key of ['DA', 'Q']) {
        const value = defaults?.lookup(N(key))
        if (value && !dict.has(N(key))) dict.set(N(key), value)
      }
      fields.push(ref)
    }
    if (!defaults) return
    for (const key of ['DA', 'NeedAppearances']) {
      const value = defaults.lookup(N(key))
      if (value && !form.has(N(key))) form.set(N(key), value)
    }
    const resources = defaults.lookup(N('DR'))
    if (!(resources instanceof PDFDict)) return
    if (!form.has(N('DR'))) form.set(N('DR'), context.obj({}))
    const into = form.lookup(N('DR'), PDFDict)
    for (const kind of resources.keys()) {
      const value = resources.lookup(kind)
      if (!(value instanceof PDFDict)) continue
      if (!(into.lookup(kind) instanceof PDFDict)) into.set(kind, context.obj({}))
      const target = into.lookup(kind, PDFDict)
      for (const key of value.keys()) if (!target.has(key)) target.set(key, pass.value(value.get(key)!))
    }
  }

  /** Which layers exist and which are switched off: without it hidden layers would become visible. */
  private layers(pass: Pass) {
    const from = this.src.catalog.lookup(N('OCProperties'))
    if (!(from instanceof PDFDict)) return
    const { catalog, context } = this.dst
    const copy = pass.value(from)
    pass.flush()
    if (!(copy instanceof PDFDict)) return
    const existing = catalog.lookup(N('OCProperties'))
    if (!(existing instanceof PDFDict)) return void catalog.set(N('OCProperties'), context.register(copy))
    const append = (a: PDFDict | undefined, b: PDFDict | undefined, key: string) => {
      const extra = b?.lookup(N(key))
      if (!a || !(extra instanceof PDFArray)) return
      const list = a.lookup(N(key))
      if (!(list instanceof PDFArray)) return a.set(N(key), extra)
      for (let i = 0; i < extra.size(); i++) list.push(extra.get(i))
    }
    append(existing, copy, 'OCGs')
    const [a, b] = [existing, copy].map((d) => d.lookupMaybe(N('D'), PDFDict))
    LAYER_LISTS.forEach((key) => append(a, b, key))
  }
}

class Pass {
  private queue: { from: PDFObject; to: PDFRef }[] = []
  private keep = new Set<PDFRef>()
  private kept = new Map<PDFRef, boolean>()

  constructor(private copier: Copier, private own: Map<PDFRef, PDFRef>, private pages: Map<PDFRef, PDFRef>) {}

  keepAnnotations(node: PDFPageLeaf) {
    const annots = node.lookup(N('Annots'))
    if (!(annots instanceof PDFArray)) return
    for (let i = 0; i < annots.size(); i++) {
      const ref = annots.get(i)
      if (ref instanceof PDFRef) this.keep.add(ref)
    }
  }

  page(node: PDFPageLeaf, ref: PDFRef): PDFPage {
    const { target } = this.copier
    const map = new Map<PDFName, PDFObject>()
    const skip = new Set(['Parent', 'Annots', 'PieceInfo', 'StructParents', 'B', ...INHERITED].map(N))
    for (const [key, value] of node.entries()) if (!skip.has(key)) map.set(key, this.value(value))
    for (const key of INHERITED) {
      const value = node.getInheritableAttribute(N(key))
      if (value) map.set(N(key), key === 'Resources' ? this.resources(node, value) : this.value(value))
    }
    const annots = node.lookup(N('Annots'))
    if (annots instanceof PDFArray) {
      const list = PDFArray.withContext(target.context)
      for (let i = 0; i < annots.size(); i++) {
        const annot = annots.lookup(i)
        if (!(annot instanceof PDFDict) || this.leadsOut(annot)) continue
        const copy = this.value(annots.get(i)!)
        list.push(copy instanceof PDFRef ? copy : target.context.register(copy))
      }
      map.set(N('Annots'), list)
    }
    const leaf = PDFPageLeaf.fromMapWithContext(map, target.context)
    const to = this.pages.get(ref)!
    target.context.assign(to, leaf)
    return PDFPage.of(leaf, to, target)
  }

  flush() {
    for (let job = this.queue.pop(); job; job = this.queue.pop()) {
      this.copier.target.context.assign(job.to, this.value(job.from))
    }
  }

  value(o: PDFObject): PDFObject {
    const { context } = this.copier.target
    if (o instanceof PDFRef) return this.ref(o)
    if (o instanceof PDFStream) {
      const dict = this.dict(o.dict)
      return PDFRawStream.of(dict, o instanceof PDFRawStream ? o.contents : o.getContents())
    }
    if (o instanceof PDFDict) return this.dict(o)
    if (o instanceof PDFArray) {
      const list = PDFArray.withContext(context)
      for (let i = 0; i < o.size(); i++) list.push(this.value(o.get(i)))
      return list
    }
    return o // names, numbers and strings never change
  }

  private ref(ref: PDFRef): PDFObject {
    const { source, target } = this.copier
    const object = source.context.lookup(ref)
    if (!object) return PDFNull
    if (object instanceof PDFPageLeaf) return this.pages.get(ref) ?? PDFNull
    if (object instanceof PDFPageTree || object instanceof PDFCatalog) return PDFNull
    const map = this.copier.mapFor(object, this.own)
    let to = map.get(ref)
    if (!to) {
      map.set(ref, (to = target.context.nextRef()))
      this.queue.push({ from: object, to })
    }
    return to
  }

  private dict(d: PDFDict): PDFDict {
    const out = PDFDict.withContext(this.copier.target.context)
    const subtype = d.lookup(N('Subtype'))
    const signature = subtype === N('Widget') && inherited(d, 'FT') === N('Sig')
    for (const [key, value] of d.entries()) {
      // a signature no longer holds in a new document: keep its picture only
      if (signature && ['V', 'FT', 'T', 'Parent', 'Kids', 'Lock', 'SV', 'MK', 'AA', 'A', 'Ff'].some((k) => key === N(k))) continue
      if (key === N('Kids') && (d.has(N('T')) || d.has(N('FT')) || d.has(N('Parent')))) {
        const kids = d.lookup(key)
        if (kids instanceof PDFArray) {
          const list = PDFArray.withContext(this.copier.target.context)
          for (let i = 0; i < kids.size(); i++) if (this.isKept(kids.get(i))) list.push(this.value(kids.get(i)))
          out.set(key, list)
          continue
        }
      }
      const isTarget = (key === N('Dest') && subtype === N('Link')) || (key === N('D') && d.lookup(N('S')) === N('GoTo'))
      out.set(key, this.value((isTarget && this.explicit(value)) || value))
    }
    if (signature) out.set(N('Subtype'), N('Stamp'))
    return out
  }

  private explicit(value: PDFObject): PDFObject | undefined {
    const dest = this.copier.destination(value)
    const page = dest && this.copier.targetPage(dest)
    if (!dest || !page || dest.get(0) === page) return dest
    const list = PDFArray.withContext(this.copier.source.context)
    list.push(page)
    for (let i = 1; i < dest.size(); i++) list.push(dest.get(i))
    return list
  }

  /** A link to a page that isn't copied. */
  private leadsOut(annot: PDFDict): boolean {
    if (annot.lookup(N('Subtype')) !== N('Link')) return false
    let value = annot.get(N('Dest'))
    if (!value) {
      const action = annot.lookup(N('A'))
      if (!(action instanceof PDFDict) || action.lookup(N('S')) !== N('GoTo')) return false
      value = action.get(N('D'))
    }
    const dest = this.copier.destination(value)
    const page = dest && this.copier.targetPage(dest)
    return !page || !this.pages.has(page)
  }

  /** Form fields: is this one, or anything below it, on a copied page? */
  private isKept(kid: PDFObject): boolean {
    if (!(kid instanceof PDFRef)) return true
    if (this.keep.has(kid)) return true
    const known = this.kept.get(kid)
    if (known !== undefined) return known
    this.kept.set(kid, false) // stops loops in broken files
    const dict = this.copier.source.context.lookup(kid)
    const kids = dict instanceof PDFDict ? dict.lookup(N('Kids')) : undefined
    let result = false
    if (kids instanceof PDFArray) for (let i = 0; i < kids.size() && !result; i++) result = this.isKept(kids.get(i))
    this.kept.set(kid, result)
    return result
  }

  /** Some programs list the pictures of every page in one shared dictionary: take only the ones this page draws. */
  private resources(node: PDFPageLeaf, value: PDFObject): PDFObject {
    const dict = value instanceof PDFRef ? this.copier.source.context.lookup(value) : value
    const pictures = dict instanceof PDFDict ? dict.lookup(N('XObject')) : undefined
    if (!(dict instanceof PDFDict) || !(pictures instanceof PDFDict)) return this.value(value)
    const drawn = this.namesIn(node.Contents())
    const all = pictures.keys()
    if (!drawn || all.every((k) => drawn.has(k))) return this.value(value)
    // a form without resources of its own draws with the page's: leave those alone
    for (const key of all) {
      const x = pictures.lookup(key)
      if (drawn.has(key) && x instanceof PDFStream && x.dict.lookup(N('Subtype')) === N('Form') && !x.dict.has(N('Resources'))) {
        return this.value(value)
      }
    }
    const { context } = this.copier.target
    const out = PDFDict.withContext(context)
    for (const [key, v] of dict.entries()) if (key !== N('XObject')) out.set(key, this.value(v))
    const used = PDFDict.withContext(context)
    for (const key of all) if (drawn.has(key)) used.set(key, this.value(pictures.get(key)!))
    out.set(N('XObject'), used)
    return out
  }

  /** Every /Name in the page's content, or null if it can't be read. */
  private namesIn(contents: PDFObject | undefined): Set<PDFName> | null {
    const names = new Set<PDFName>()
    const parts = contents instanceof PDFArray ? [...Array(contents.size()).keys()].map((i) => contents.lookup(i)) : [contents]
    try {
      for (const part of parts) {
        if (part instanceof PDFRawStream) {
          const content = new TextDecoder('latin1').decode(decodePDFRawStream(part).decode())
          for (const m of content.matchAll(/\/([^\s/[\]<>(){}%\0]+)/g)) names.add(N(m[1]!))
        } else if (part) return null
      }
    } catch {
      return null
    }
    return names
  }
}

/** Copies pages (0-based, repeats allowed) with their links, form fields and bookmarks. Add the result with addPage. */
export function copyPages(src: PDFDocument, dst: PDFDocument, indices: number[]): PDFPage[] {
  return new Copier(src, dst).run(indices)
}

/** Title, author, language…: for tools that give back a part or a new order of one document. */
export function copyInfo(src: PDFDocument, dst: PDFDocument): void {
  const info = src.context.lookup(src.context.trailerInfo.Info)
  if (info instanceof PDFDict) {
    const out = PDFDict.withContext(dst.context)
    for (const key of INFO) {
      const value = info.lookup(N(key))
      if (value instanceof PDFString || value instanceof PDFHexString) out.set(N(key), value)
    }
    dst.context.trailerInfo.Info = dst.context.register(out)
  }
  const lang = src.catalog.lookup(N('Lang'))
  if (lang instanceof PDFString || lang instanceof PDFHexString) dst.catalog.set(N('Lang'), lang)
}
