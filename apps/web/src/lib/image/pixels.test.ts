import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { adjust, enlarge, gifWriter, kindOf, smallPng, smallSvg, targetSize, type Pixels } from './pixels'

const paint = (width: number, height: number, at: (x: number, y: number) => number[]): Pixels => ({
  data: Uint8ClampedArray.from(Array.from({ length: width * height }, (_, i) => at(i % width, Math.floor(i / width))).flat()),
  width,
  height,
})

describe('targetSize', () => {
  it.each([
    ['half', { by: 'percent', percent: 50 }, [400, 300]],
    ['one side', { by: 'pixels', width: 200 }, [200, 150]],
    ['inside a box', { by: 'pixels', width: 200, height: 100 }, [133, 100]],
    ['stretched', { by: 'pixels', width: 200, height: 100, stretch: true }, [200, 100]],
    ['not larger by accident', { by: 'pixels', width: 1600 }, [800, 600]],
    ['larger on purpose', { by: 'pixels', width: 1600, enlarge: true }, [1600, 1200]],
    ['nothing given', { by: 'pixels' }, [800, 600]],
  ] as const)('%s', (_, options, size) => expect(targetSize(800, 600, options)).toEqual(size))
})

/** Reads back our own PNGs: 8 bit palette, no filters. */
function readPng(png: Uint8Array) {
  const view = new DataView(png.buffer)
  const parts: Record<string, Uint8Array> = {}
  for (let at = 8; at < png.length; ) {
    const size = view.getUint32(at)
    parts[String.fromCharCode(...png.subarray(at + 4, at + 8))] = png.subarray(at + 8, at + 8 + size)
    at += size + 12
  }
  const [w, rows] = [view.getUint32(16), inflateSync(parts.IDAT!)]
  return (x: number, y: number) => {
    const i = rows[y * (w + 1) + 1 + x]!
    return [...parts.PLTE!.subarray(i * 3, i * 3 + 3), parts.tRNS?.[i] ?? 255]
  }
}

describe('smallPng', () => {
  it('keeps the picture and its transparency', () => {
    const p = paint(40, 30, (x) => (x < 20 ? [255, 0, 0, 255] : [0, 0, 0, 0]))
    const at = readPng(smallPng(p, 256))
    expect(at(39, 29)[3]).toBe(0)
    const [r, g, b, a] = at(3, 3)
    expect(r).toBeGreaterThan(235)
    expect(g! + b!).toBeLessThan(20)
    expect(a).toBeGreaterThan(235)
  })
})

describe('gifWriter', () => {
  it('writes every frame', () => {
    const gif = gifWriter()
    gif.add(paint(8, 8, () => [255, 0, 0, 255]), 500)
    gif.add(paint(8, 8, () => [0, 0, 255, 255]), 500)
    const bytes = gif.finish()
    expect(kindOf(bytes)).toBe('gif')
    const text = Buffer.from(bytes).toString('latin1')
    expect(text).toContain('NETSCAPE2.0') // repeats
    expect(text.match(/\x21\xf9\x04[\s\S]\x32\x00/g)).toHaveLength(2) // two frames of 50/100 s
  })
})

describe('adjust', () => {
  const grey = () => paint(1, 1, () => [200, 100, 50, 255])
  it('leaves a picture alone at zero', () => {
    const p = grey()
    adjust(p, {})
    expect([...p.data]).toEqual([200, 100, 50, 255])
  })
  it('takes the colour out, and makes it lighter', () => {
    const p = grey()
    adjust(p, { saturation: -100 })
    expect(new Set([...p.data].slice(0, 3)).size).toBe(1)
    const q = grey()
    adjust(q, { brightness: 40 })
    expect(q.data[1]).toBeGreaterThan(100)
  })
})

describe('enlarge', () => {
  it('keeps flat areas, edges in place, and clear pixels clear', async () => {
    const p = paint(12, 12, (x) => (x < 6 ? [10, 120, 240, 255] : [0, 0, 0, 0]))
    const big = await enlarge(p, 4, 0.5)
    expect([big.width, big.height]).toEqual([48, 48])
    const at = (x: number, y: number) => [...big.data.subarray((y * 48 + x) * 4, (y * 48 + x) * 4 + 4)]
    expect(at(4, 20)).toEqual([10, 120, 240, 255])
    expect(at(44, 20)[3]).toBe(0)
    // no dark fringe where the colour ends
    const [, , b, a] = at(23, 20)
    expect(a).toBeGreaterThan(90)
    expect(b).toBeGreaterThan(215)
  })
})

it('smallSvg removes comments and editor data only', () => {
  const svg = '<svg xmlns="a" inkscape:version="1"><!-- hi -->\n  <metadata><x/></metadata>\n  <path d="M0 0"/>\n</svg>'
  expect(smallSvg(svg)).toBe('<svg xmlns="a"><path d="M0 0"/></svg>')
  expect(smallSvg('<svg><text>a <b>b</b> <i>c</i></text></svg>')).toContain('</b>\n<i>') // a space must stay a space
})

it('kindOf goes by content', () => {
  expect(kindOf(new TextEncoder().encode('<?xml version="1.0"?>\n<svg width="1"/>'))).toBe('svg')
  expect(kindOf(Uint8Array.of(0xff, 0xd8, 0xff))).toBe('jpg')
  expect(kindOf(new TextEncoder().encode('hello'))).toBe('other')
})

it('the vision library talks to nobody', () => {
  // releases after 0.10.21 report usage to Google: do not update without reading what is sent
  const file = createRequire(import.meta.url).resolve('@mediapipe/tasks-vision')
  for (const name of [file, file.replace(/vision_bundle\.\w+$/, 'wasm/vision_wasm_internal.js')]) {
    expect(readFileSync(name, 'utf8')).not.toMatch(/https?:\/\/[^"'\s]*(googleapis|gstatic|google\.com)|sendBeacon/)
  }
})
