import { describe, expect, it } from 'vitest'
import { compareText, shorten } from './diff'
import { joinItems } from './page-text'
import { findPii, stillThere } from './pii'
import { passagesOf, search } from './search'
import { keySentences, toMarkdown } from './summarize'

const item = (str: string, y: number, height = 10, hasEOL = true) => ({ str, hasEOL, height, transform: [height, 0, 0, height, 50, y] })

describe('joinItems', () => {
  it('joins lines, mends hyphens and separates headings and paragraphs', () => {
    const text = joinItems([item('Big title', 700, 20), item('The agree-', 670), item('ment starts', 658), item('today.', 646), item('Next part.', 610)])
    expect(text).toBe('Big title\n\nThe agreement starts today.\n\nNext part.')
  })
})

describe('compareText', () => {
  const kinds = (a: string[], b: string[], limit?: number) => compareText(a, b, limit).map((c) => [c.kind, c.text])

  it('finds a changed word and names both pages', () => {
    const d = compareText(['one two', 'pay 100 now'], ['one two pay 250 now'])
    expect(d.map((c) => [c.kind, c.text])).toEqual([['same', 'one two pay'], ['removed', '100'], ['added', '250'], ['same', 'now']])
    expect(d[1]!.pageA).toBe(2)
    expect(d[2]!.pageB).toBe(1)
  })
  it('ignores moved page breaks', () => expect(kinds(['a b', 'c d'], ['a', 'b c d'])).toEqual([['same', 'a b c d']]))
  it('handles empty, added and removed text', () => {
    expect(kinds([], [])).toEqual([])
    expect(kinds([''], ['x y'])).toEqual([['added', 'x y']])
    expect(kinds(['x y'], [''])).toEqual([['removed', 'x y']])
  })
  it('falls back to pages when the documents differ too much', () => {
    expect(kinds(['a b c d', 'same'], ['w x y z', 'same'], 3)).toEqual([['removed', 'a b c d'], ['added', 'w x y z'], ['same', 'same']])
  })
  it('always rebuilds both documents', () => {
    let seed = 7
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    for (let round = 0; round < 300; round++) {
      const make = () => Array.from({ length: next(4) }, () => Array.from({ length: next(12) }, () => 'abc'[next(3)]).join(' '))
      const [a, b] = [make(), make()]
      const d = compareText(a, b)
      const side = (skip: string) => d.filter((c) => c.kind !== skip).map((c) => c.text).join(' ')
      expect(side('added')).toBe(a.filter(Boolean).join(' '))
      expect(side('removed')).toBe(b.filter(Boolean).join(' '))
    }
  })
  it('copes with long documents', () => {
    const words = Array.from({ length: 60_000 }, (_, i) => `w${i % 977}`)
    const edited = [...words]
    for (let i = 500; i < 60_000; i += 1000) edited[i] = 'EDIT'
    expect(compareText([words.join(' ')], [edited.join(' ')]).filter((c) => c.kind === 'added')).toHaveLength(60)
  })
  it('shortens unchanged text', () => {
    const long = Array.from({ length: 40 }, (_, i) => i).join(' ')
    expect(shorten(long, false, false, 2)).toBe('0 1 … 38 39')
    expect(shorten(long, true, false, 2)).toBe('… 38 39')
    expect(shorten(long, false, true, 2)).toBe('0 1 …')
  })
})

const DOC = [
  'Lease agreement\n\nThe tenant rents the apartment for twelve months. The monthly rent is 900 euros, payable on the first day of the month.',
  'The tenant may end the lease with three months of written notice. Pets are allowed only with written permission from the landlord.',
]

describe('search', () => {
  const passages = passagesOf(DOC, 14)
  it('finds the right page, also for other word forms', () => {
    expect(search(passages, 'How much is the monthly rent?')[0]!.page).toBe(1)
    expect(search(passages, 'Is a pet allowed?')[0]!.text).toContain('Pets')
  })
  it('returns nothing when the words are not there', () => expect(search(passages, 'dragon helicopter')).toEqual([]))
  it('works for Hindi', () => expect(search(passagesOf(['यह किराया अनुबंध है।', 'भुगतान की तारीख पहली है।']), 'भुगतान')[0]!.page).toBe(2))
})

describe('keySentences', () => {
  it('quotes the document in order with pages and skips headings and repeats', () => {
    const pages = [...DOC, DOC[0]!]
    const lines = keySentences(pages, 'short')
    expect(lines.length).toBe(4)
    expect(lines.map((l) => l.page)).toEqual([1, 1, 2, 2])
    for (const l of lines) expect(pages[l.page - 1]).toContain(l.text)
    expect(toMarkdown('a.pdf', lines)).toContain('[p. 2]')
  })
  it('is empty for a scan', () => expect(keySentences(['', ''])).toEqual([]))
})

describe('findPii', () => {
  const types = (t: string) => findPii([t]).map((f) => f.type)
  it('finds each kind', () => {
    expect(types('Mail jane.doe@example.com or call +91 98765 43210')).toEqual(['EMAIL', 'PHONE'])
    expect(types('Card 4111 1111 1111 1111.')).toEqual(['CREDIT_CARD'])
    expect(types('IBAN DE89 3704 0044 0532 0130 00')).toEqual(['IBAN'])
    expect(types('PAN ABCDE1234F, Aadhaar 2345 6789 0123, SSN 123-45-6789, host 192.168.10.20')).toEqual(['IN_PAN', 'IN_AADHAAR', 'US_SSN', 'IP_ADDRESS'])
  })
  it('leaves ordinary numbers alone', () => expect(types('Invoice 2024, total 1,250.00 for 12 items, card 4111 1111 1111 1112')).not.toContain('CREDIT_CARD'))
  it('double-checks whatever the spacing', () => expect(stillThere(['call 98765-43210'], ['98765 43210', 'gone'])).toEqual(['98765 43210']))
})
