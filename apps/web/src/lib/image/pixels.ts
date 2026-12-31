import { zlibSync } from 'fflate'
import { applyPalette, GIFEncoder, quantize } from 'gifenc'

/** Picture maths without a canvas, so that it can be tested. RGBA bytes in, RGBA bytes out. */

export type Pixels = { data: Uint8ClampedArray; width: number; height: number }

export type ResizeOptions = { by?: 'percent' | 'pixels'; percent?: number; width?: number; height?: number; stretch?: boolean; enlarge?: boolean }

/** New size of a picture. A side of 0 follows from the other one. */
export function targetSize(w: number, h: number, o: ResizeOptions): [number, number] {
  let kx: number
  let ky: number
  if (o.by === 'pixels') {
    const [x, y] = [(o.width ?? 0) / w, (o.height ?? 0) / h]
    if (!x && !y) return [w, h]
    if (x && y) [kx, ky] = o.stretch ? [x, y] : [Math.min(x, y), Math.min(x, y)]
    else kx = ky = x || y
  } else kx = ky = (o.percent ?? 100) / 100
  if (!o.enlarge && o.by === 'pixels') [kx, ky] = [Math.min(1, kx), Math.min(1, ky)]
  return [Math.max(1, Math.round(w * kx)), Math.max(1, Math.round(h * ky))]
}

export function hasAlpha({ data }: Pixels): boolean {
  for (let i = 3; i < data.length; i += 4) if (data[i]! < 255) return true
  return false
}

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c
})
function chunk(type: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(body.length + 12)
  const view = new DataView(out.buffer)
  view.setUint32(0, body.length)
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i)
  out.set(body, 8)
  let crc = 0xffffffff
  for (let i = 4; i < out.length - 4; i++) crc = CRC[(crc ^ out[i]!) & 255]! ^ (crc >>> 8)
  view.setUint32(out.length - 4, ~crc >>> 0)
  return out
}

/** PNG with a palette: a fraction of the size the browser's own encoder gives, with hardly a visible difference. */
export function smallPng(p: Pixels, colours: number): Uint8Array {
  const alpha = hasAlpha(p)
  const format = alpha ? 'rgba4444' : 'rgb565'
  const palette = quantize(p.data, colours, { format })
  const index = applyPalette(p.data, palette, format)
  const head = new Uint8Array(13)
  const view = new DataView(head.buffer)
  view.setUint32(0, p.width)
  view.setUint32(4, p.height)
  head.set([8, 3, 0, 0, 0], 8) // 8 bits, palette
  const rows = new Uint8Array((p.width + 1) * p.height) // each row starts with filter type 0
  for (let y = 0; y < p.height; y++) rows.set(index.subarray(y * p.width, (y + 1) * p.width), y * (p.width + 1) + 1)
  const parts = [
    Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
    chunk('IHDR', head),
    chunk('PLTE', Uint8Array.from(palette.flatMap((c) => c.slice(0, 3)))),
    ...(alpha ? [chunk('tRNS', Uint8Array.from(palette.map((c) => c[3]!)))] : []),
    chunk('IDAT', zlibSync(rows, { level: 9 })),
    chunk('IEND', new Uint8Array()),
  ]
  const out = new Uint8Array(parts.reduce((n, x) => n + x.length, 0))
  let at = 0
  for (const x of parts) {
    out.set(x, at)
    at += x.length
  }
  return out
}

/** Collects frames into an animated GIF (or a still one). `delay` in milliseconds. */
export function gifWriter(colours = 256) {
  const gif = GIFEncoder()
  return {
    add(p: Pixels, delay = 0) {
      const alpha = hasAlpha(p)
      const format = alpha ? 'rgba4444' : 'rgb565'
      const palette = quantize(p.data, colours, { format, oneBitAlpha: alpha })
      const clear = alpha ? palette.findIndex((c) => c[3] === 0) : -1
      gif.writeFrame(applyPalette(p.data, palette, format), p.width, p.height, {
        palette, delay, transparent: clear >= 0, transparentIndex: Math.max(0, clear), dispose: clear >= 0 ? 2 : 1,
      })
    },
    finish(): Uint8Array {
      gif.finish()
      return gif.bytes()
    },
  }
}

export type Look = { brightness?: number; contrast?: number; saturation?: number; warmth?: number; fade?: number }

/** Changes colours in place. Every value goes from -100 to 100 and 0 changes nothing. */
export function adjust({ data }: Pixels, { brightness = 0, contrast = 0, saturation = 0, warmth = 0, fade = 0 }: Look): void {
  if (!brightness && !contrast && !saturation && !warmth && !fade) return
  const light = brightness * 1.1
  const c = contrast >= 0 ? 1 + contrast / 60 : 1 + contrast / 125
  const s = saturation >= 0 ? 1 + saturation / 60 : 1 + saturation / 100
  const f = fade / 100
  for (let i = 0; i < data.length; i += 4) {
    let r = (data[i]! + light - 128) * c + 128
    let g = (data[i + 1]! + light - 128) * c + 128
    let b = (data[i + 2]! + light - 128) * c + 128
    const grey = 0.299 * r + 0.587 * g + 0.114 * b
    r = grey + (r - grey) * s + warmth * 0.35
    g = grey + (g - grey) * s
    b = grey + (b - grey) * s - warmth * 0.35
    data[i] = r + (140 - r) * f * 0.4 // the array rounds and clamps
    data[i + 1] = g + (135 - g) * f * 0.4
    data[i + 2] = b + (140 - b) * f * 0.4
  }
}

const lanczos = (x: number) => (x === 0 ? 1 : Math.abs(x) >= 3 ? 0 : (3 * Math.sin(Math.PI * x) * Math.sin((Math.PI * x) / 3)) / (Math.PI * Math.PI * x * x))

/** Which source pixels, with which weight, make up each new pixel of a row. */
function weights(k: number, from: number) {
  const at = new Int32Array(from * k * 6)
  const w = new Float32Array(from * k * 6)
  for (let i = 0; i < from * k; i++) {
    const x = (i + 0.5) / k - 0.5
    const first = Math.floor(x) - 2
    let sum = 0
    for (let j = 0; j < 6; j++) sum += w[i * 6 + j] = lanczos(x - first - j)
    for (let j = 0; j < 6; j++) {
      w[i * 6 + j]! /= sum
      at[i * 6 + j] = Math.min(from - 1, Math.max(0, first + j))
    }
  }
  return { at, w }
}

/**
 * Enlarges with a Lanczos filter and then sharpens the edges. Clearer than what a browser does, but it
 * cannot invent details that are not in the picture. `pause` lets the page breathe between rows.
 */
export async function enlarge(p: Pixels, k: number, sharpen: number, pause: (done: number) => Promise<void> = async () => {}): Promise<Pixels> {
  const { data, width: w, height: h } = p
  const [W, H] = [w * k, h * k]
  // colours count by how opaque they are, or clear pixels would bleed into the edges
  const solid = new Float32Array(w * h * 4)
  for (let i = 0; i < solid.length; i += 4) {
    const a = data[i + 3]! / 255
    for (let c = 0; c < 3; c++) solid[i + c] = data[i + c]! * a
    solid[i + 3] = data[i + 3]!
  }
  const across = weights(k, w)
  const down = weights(k, h)
  const wide = new Float32Array(W * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4
      for (let j = x * 6; j < x * 6 + 6; j++) {
        const s = (y * w + across.at[j]!) * 4
        const q = across.w[j]!
        for (let c = 0; c < 4; c++) wide[o + c]! += solid[s + c]! * q
      }
    }
    if (y % 64 === 0) await pause((y / h) * 0.3)
  }
  const out = new Uint8ClampedArray(W * H * 4)
  const row = (y: number) => {
    const r = new Float32Array(W * 4)
    for (let j = y * 6; j < y * 6 + 6; j++) {
      const s = down.at[j]! * W * 4
      const q = down.w[j]!
      for (let i = 0; i < r.length; i++) r[i]! += wide[s + i]! * q
    }
    return r
  }
  let [above, here] = [row(0), row(0)]
  for (let y = 0; y < H; y++) {
    const below = y + 1 < H ? row(y + 1) : here
    for (let x = 0; x < W; x++) {
      const i = x * 4
      const [l, r] = [x ? i - 4 : i, x + 1 < W ? i + 4 : i]
      const a = Math.min(255, Math.max(0, here[i + 3]!))
      const o = (y * W + x) * 4
      for (let c = 0; c < 3; c++) {
        const v = here[i + c]!
        const blur = (above[i + c]! + below[i + c]! + here[l + c]! + here[r + c]!) / 4
        out[o + c] = a ? ((v + (v - blur) * sharpen) * 255) / a : 0
      }
      out[o + 3] = a
    }
    ;[above, here] = [here, below]
    if (y % 64 === 0) await pause(0.3 + (y / H) * 0.7)
  }
  return { data: out, width: W, height: H }
}

/** Removes what only the drawing program needs. Leaves everything that is drawn as it is. */
export function smallSvg(text: string): string {
  return text
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\?xml-stylesheet[\s\S]*?\?>|<metadata\b[\s\S]*?<\/metadata>/g, (m) => (m.startsWith('<?') ? m : ''))
    .replace(/<sodipodi:namedview\b(?:[^>]*\/>|[\s\S]*?<\/sodipodi:namedview>)/g, '')
    .replace(/\s(?:inkscape|sodipodi):[\w-]+="[^"]*"/g, '')
    .replace(/>\s+</g, /<(?:text|style|script|foreignObject)\b/.test(text) ? '>\n<' : '><')
    .trim()
}

/** What kind of picture is it? Looks at the content, since names lie. */
export function kindOf(b: Uint8Array): 'jpg' | 'png' | 'gif' | 'webp' | 'svg' | 'heic' | 'tiff' | 'psd' | 'other' {
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpg'
  if (b[0] === 0x89 && b[1] === 0x50) return 'png'
  const head = String.fromCharCode(...b.subarray(0, 1000))
  if (head.startsWith('GIF8')) return 'gif'
  if (/^....ftyp(hei[cxms]|hev[cx]|mif1|msf1)/s.test(head)) return 'heic'
  if (/^(II\*\0|MM\0\*)/.test(head)) return 'tiff'
  if (head.startsWith('8BPS')) return 'psd'
  if (head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') return 'webp'
  return /<svg[\s>]/i.test(head) || (/^\s*(\uFEFF|ï»¿)?\s*<\?xml/.test(head) && /<svg[\s>]/i.test(new TextDecoder().decode(b.subarray(0, 20_000)))) ? 'svg' : 'other'
}
