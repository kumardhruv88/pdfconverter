import type { Pixels } from './pixels'

/** Reads animated GIFs frame by frame, in every browser. Damaged files give an error, never an endless loop. */

export type GifFrame = Pixels & { delay: number } // the whole picture as shown, delay in milliseconds

class Reader {
  at = 0
  constructor(private bytes: Uint8Array) {}
  u8(): number {
    if (this.at >= this.bytes.length) throw new Error('GIF ends too early')
    return this.bytes[this.at++]!
  }
  u16(): number {
    return this.u8() | (this.u8() << 8)
  }
  take(n: number): Uint8Array {
    if (this.at + n > this.bytes.length) throw new Error('GIF ends too early')
    return this.bytes.subarray(this.at, (this.at += n))
  }
  /** Data comes in blocks of at most 255 bytes. */
  blocks(): Uint8Array {
    const parts: Uint8Array[] = []
    for (let n = this.u8(); n; n = this.u8()) parts.push(this.take(n))
    const all = new Uint8Array(parts.reduce((s, p) => s + p.length, 0))
    let to = 0
    for (const p of parts) {
      all.set(p, to)
      to += p.length
    }
    return all
  }
}

/** LZW: codes of growing length, each standing for a run of pixels. */
export function unpack(data: Uint8Array, minBits: number, count: number): Uint8Array {
  if (minBits < 1 || minBits > 11) throw new Error('bad GIF data')
  const out = new Uint8Array(count)
  const clear = 1 << minBits
  const prefix = new Int16Array(4096)
  const last = new Uint8Array(4096)
  const stack = new Uint8Array(4097)
  for (let i = 0; i < clear; i++) last[i] = i
  let [bits, next, previous, first] = [minBits + 1, clear + 2, -1, 0]
  let [buffer, have, at, n] = [0, 0, 0, 0]
  while (n < count) {
    while (have < bits) {
      if (at >= data.length) return out // cut short: the rest stays the first colour
      buffer |= data[at++]! << have
      have += 8
    }
    let code = buffer & ((1 << bits) - 1)
    buffer >>>= bits
    have -= bits
    if (code === clear) {
      ;[bits, next, previous] = [minBits + 1, clear + 2, -1]
      continue
    }
    if (code === clear + 1) break
    if (previous < 0) {
      if (code >= clear) throw new Error('bad GIF data')
      out[n++] = first = code
      previous = code
      continue
    }
    if (code > next) throw new Error('bad GIF data')
    const now = code
    let top = 0
    if (code === next) {
      stack[top++] = first
      code = previous
    }
    while (code >= clear) {
      stack[top++] = last[code]!
      code = prefix[code]!
    }
    first = code
    stack[top++] = first
    while (top && n < count) out[n++] = stack[--top]!
    if (next < 4096) {
      prefix[next] = previous
      last[next] = first
      if (++next === 1 << bits && bits < 12) bits++
    }
    previous = now
  }
  return out
}

/** Size and number of frames, without unpacking any picture. */
export function gifFacts(bytes: Uint8Array): { width: number; height: number; frames: number } {
  let [width, height, frames] = [0, 0, 0]
  walk(bytes, (w, h) => ([width, height] = [w, h]), () => void frames++)
  return { width, height, frames }
}

type Image = { x: number; y: number; w: number; h: number; colours: Uint8Array; interlaced: boolean; bits: number; data: Uint8Array; delay: number; dispose: number; clear: number }

function walk(bytes: Uint8Array, start: (w: number, h: number) => void, image: (i: Image) => void) {
  const r = new Reader(bytes)
  if (String.fromCharCode(...r.take(6)).slice(0, 4) !== 'GIF8') throw new Error('not a GIF')
  const [w, h, flags] = [r.u16(), r.u16(), r.u8()]
  if (!w || !h) throw new Error('empty GIF')
  r.take(2)
  const shared = flags & 0x80 ? r.take(3 << ((flags & 7) + 1)) : new Uint8Array(768)
  start(w, h)
  let [delay, dispose, clear] = [0, 0, -1]
  for (let seen = 0; r.at < bytes.length; ) {
    const kind = r.u8()
    if (kind === 0x3b) return
    if (kind === 0x21) {
      const label = r.u8()
      const body = r.blocks()
      if (label === 0xf9 && body.length >= 4) {
        delay = (body[1]! | (body[2]! << 8)) * 10
        dispose = (body[0]! >> 2) & 7
        clear = body[0]! & 1 ? body[3]! : -1
      }
    } else if (kind === 0x2c) {
      const [x, y, iw, ih, f] = [r.u16(), r.u16(), r.u16(), r.u16(), r.u8()]
      const colours = f & 0x80 ? r.take(3 << ((f & 7) + 1)) : shared
      const bits = r.u8()
      image({ x, y, w: iw, h: ih, colours, interlaced: Boolean(f & 0x40), bits, data: r.blocks(), delay, dispose, clear })
      seen++
      ;[delay, dispose, clear] = [0, 0, -1]
    } else if (seen) return // rubbish after the last picture
    else throw new Error('bad GIF')
  }
}

/** The rows of an interlaced picture come in four rounds. */
function* rows(h: number, interlaced: boolean): Generator<number> {
  const rounds = interlaced ? [[0, 8], [4, 8], [2, 4], [1, 2]] : [[0, 1]]
  for (const [from, step] of rounds) for (let y = from!; y < h; y += step!) yield y
}

/** Calls `each` with every frame in turn. The pixels are reused: copy them to keep them. */
export async function readGif(bytes: Uint8Array, each: (frame: GifFrame, i: number) => void | Promise<void>): Promise<void> {
  const images: Image[] = []
  let [width, height] = [0, 0]
  walk(bytes, (w, h) => ([width, height] = [w, h]), (i) => void images.push(i))
  const canvas = new Uint8ClampedArray(width * height * 4)
  for (const [n, i] of images.entries()) {
    const before = i.dispose === 3 ? canvas.slice() : null
    const index = unpack(i.data, i.bits, i.w * i.h)
    let from = 0
    for (const row of rows(i.h, i.interlaced)) {
      const y = i.y + row
      for (let x = 0; x < i.w; x++) {
        const c = index[from++]!
        if (c === i.clear || y >= height || i.x + x >= width) continue
        const to = (y * width + i.x + x) * 4
        canvas[to] = i.colours[c * 3] ?? 0
        canvas[to + 1] = i.colours[c * 3 + 1] ?? 0
        canvas[to + 2] = i.colours[c * 3 + 2] ?? 0
        canvas[to + 3] = 255
      }
    }
    // browsers show very short delays as a tenth of a second
    await each({ data: canvas, width, height, delay: i.delay < 20 ? 100 : i.delay }, n)
    if (before) canvas.set(before)
    else if (i.dispose === 2) {
      for (let y = i.y; y < Math.min(height, i.y + i.h); y++) canvas.fill(0, (y * width + i.x) * 4, (y * width + Math.min(width, i.x + i.w)) * 4)
    }
  }
}
