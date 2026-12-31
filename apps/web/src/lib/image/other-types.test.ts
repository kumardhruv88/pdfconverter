import { initializeCanvas, writePsdUint8Array } from 'ag-psd'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import UTIF from 'utif2'
import { expect, it } from 'vitest'
import { readPhotoshop, readTiff } from './other-types'
import { kindOf } from './pixels'

const red = () => Uint8ClampedArray.from(Array.from({ length: 6 }, () => [255, 0, 0, 255]).flat())

it('reads a TIFF', async () => {
  const file = UTIF.encodeImage(red().buffer as ArrayBuffer, 3, 2)
  expect(kindOf(new Uint8Array(file))).toBe('tiff')
  const p = await readTiff(file)
  expect([p.width, p.height, ...p.data.subarray(0, 4)]).toEqual([3, 2, 255, 0, 0, 255])
})

it('reads a Photoshop file', async () => {
  // browsers have a canvas, the test runner does not
  const data = (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }) as unknown as ImageData
  initializeCanvas(() => { throw new Error('no canvas should be needed') }, data)
  const file = writePsdUint8Array({ width: 3, height: 2, imageData: { width: 3, height: 2, data: red() } as unknown as ImageData })
  expect(kindOf(file)).toBe('psd')
  const p = await readPhotoshop(file.slice().buffer as ArrayBuffer)
  expect([p.width, p.height, ...p.data.subarray(0, 4)]).toEqual([3, 2, 255, 0, 0, 255])
})

it('knows iPhone photos, and their reader has the shape we call', async () => {
  expect(kindOf(new TextEncoder().encode('\0\0\0\x18ftypheic\0\0\0\0'))).toBe('heic')
  const path = createRequire(import.meta.url).resolve('libheif-js/package.json').replace('package.json', 'libheif-wasm/libheif-bundle.mjs')
  expect(readFileSync(path, 'utf8')).not.toMatch(/sendBeacon|googleapis/)
  const m = (await import(/* @vite-ignore */ pathToFileURL(path).href)) as { default: unknown }
  const made = typeof m.default === 'function' && !('HeifDecoder' in m.default) ? await (m.default as () => unknown)() : m.default
  const decoder = new (made as { HeifDecoder: new () => { decode(b: Uint8Array): unknown[] } }).HeifDecoder()
  expect(decoder.decode(new Uint8Array(100))).toHaveLength(0) // not a photo: an empty list, no crash
})
