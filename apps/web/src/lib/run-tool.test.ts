import { expect, it, vi } from 'vitest'
import { PAGE_RANGE } from '@/components/options-form'
import { runTool } from './run-tool'
import { getTool } from './tools'

const ran: string[][] = []
vi.mock('./pdf-runner', () => ({
  runClientTool: async (_id: string, files: File[], _o: unknown, progress: (p: number, s: string) => void) => {
    ran.push(files.map((f) => f.name))
    progress(0.5, 'half')
    return files.map((f) => ({ name: `${f.name}.out`, bytes: new Uint8Array(), mime: '' }))
  },
}))
const file = (name: string) => new File([], name)

it('runs a tool that takes one file once for every file', async () => {
  const seen: number[] = []
  const out = await runTool(getTool('page-numbers')!, [file('a'), file('b')], {}, (p) => seen.push(p))
  expect(ran.splice(0)).toEqual([['a'], ['b']])
  expect(out.map((o) => o.name)).toEqual(['a.out', 'b.out'])
  expect(seen).toEqual([0.25, 0.75])

  await runTool(getTool('merge')!, [file('a'), file('b')], {}, () => {})
  expect(ran.splice(0)).toEqual([['a', 'b']])
})

it('lets the browser check page ranges like the server does', () => {
  const browser = new RegExp(`^(?:${PAGE_RANGE})$`, 'v') // how the pattern attribute is read
  const server = new RegExp((getTool('watermark')!.options.properties as { pages: { pattern: string } }).pages.pattern)
  for (const text of ['all', '1', '1-3, 5, 8-', ' 2 - 4 ', '', '1,,2', 'a', '-3', '1;2']) {
    expect(text === '' || browser.test(text), text).toBe(text === '' || server.test(text))
  }
})
