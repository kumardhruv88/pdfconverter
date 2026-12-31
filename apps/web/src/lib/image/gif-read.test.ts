import { describe, expect, it } from 'vitest'
import { gifFacts, readGif } from './gif-read'
import { gifWriter, type Pixels } from './pixels'

const paint = (width: number, height: number, at: (x: number, y: number) => number[]): Pixels => ({
  data: Uint8ClampedArray.from(Array.from({ length: width * height }, (_, i) => at(i % width, Math.floor(i / width))).flat()), width, height,
})
const frames = async (bytes: Uint8Array) => {
  const out: { delay: number; data: Uint8ClampedArray }[] = []
  await readGif(bytes, (f) => void out.push({ delay: f.delay, data: f.data.slice() }))
  return out
}

describe('readGif', () => {
  it('reads back what was written, with many colours and long codes', async () => {
    const source = paint(200, 120, (x, y) => [(x * 7) % 256, (y * 13) % 256, (x * y) % 256, 255])
    const gif = gifWriter()
    gif.add(source, 250)
    gif.add(paint(200, 120, () => [255, 0, 0, 255]), 400)
    const bytes = gif.finish()
    expect(gifFacts(bytes)).toEqual({ width: 200, height: 120, frames: 2 })
    const [a, b] = await frames(bytes)
    expect([a!.delay, b!.delay]).toEqual([250, 400])
    // 256 colours for a picture with thousands: close, not equal
    let off = 0
    for (let i = 0; i < source.data.length; i++) off += Math.abs(source.data[i]! - a!.data[i]!)
    expect(off / source.data.length).toBeLessThan(14)
    expect([...b!.data.subarray(0, 4)]).toEqual([255, 0, 0, 255])
  })

  it('keeps clear pixels clear, also after a full frame', async () => {
    const gif = gifWriter()
    gif.add(paint(10, 10, (x) => (x < 5 ? [0, 0, 255, 255] : [0, 0, 0, 0])), 100)
    gif.add(paint(10, 10, (x) => (x < 5 ? [0, 0, 0, 0] : [0, 0, 255, 255])), 100)
    const [a, b] = await frames(gif.finish())
    expect([a!.data[3], a!.data[9 * 4 + 3]]).toEqual([255, 0])
    expect([b!.data[3], b!.data[9 * 4 + 3]]).toEqual([0, 255])
  })

  it('refuses damaged files instead of hanging', async () => {
    const gif = gifWriter()
    gif.add(paint(50, 50, (x, y) => [x * 5, y * 5, 0, 255]))
    const bytes = gif.finish()
    await expect(frames(bytes.subarray(0, 20))).rejects.toThrow()
    await expect(frames(new TextEncoder().encode('hello there'))).rejects.toThrow()
    for (let k = 0; k < 300; k++) {
      const broken = bytes.slice()
      broken[10 + ((k * 37) % (bytes.length - 10))] = (k * 91) % 256
      await frames(broken.slice(0, 5000)).catch(() => {}) // must simply come back
    }
  })
})
