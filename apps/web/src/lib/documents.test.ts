import { expect, it } from 'vitest'
import { allPages, whereIs } from './documents'
import { passagesOf, search } from './search'

const docs = [{ name: 'lease.pdf', pages: ['Rent is due on the fifth.', 'Pets need permission.'] }, { name: 'gym.pdf', pages: ['The gym opens at six.', 'Towels are free.'] }]

it('finds the answer in the right document and on its own page number', () => {
  const [best] = search(passagesOf(allPages(docs)), 'Are towels free?')
  expect(whereIs(docs, best!.page)).toEqual({ name: 'gym.pdf', page: 2 })
  expect(whereIs(docs, 1)).toEqual({ name: 'lease.pdf', page: 1 })
})
