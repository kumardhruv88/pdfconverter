import { unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { zipOutputs } from './zip'

describe('zipOutputs', () => {
  it('zips outputs and de-duplicates names', async () => {
    const o = (name: string) => ({ name, bytes: new Uint8Array([1, 2, 3]), mime: 'application/pdf' })
    const blob = zipOutputs([o('a.pdf'), o('a.pdf'), o('b.pdf')])
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()))
    expect(Object.keys(files).sort()).toEqual(['a.pdf', 'a_2.pdf', 'b.pdf'])
  })
})
