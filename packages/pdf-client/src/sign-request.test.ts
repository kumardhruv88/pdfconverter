import { describe, expect, it } from 'vitest'
import { isComplete, parseRequest, waitingFor, type SignRequest } from './sign-request'

const good: SignRequest = {
  v: 1,
  message: 'Please sign by Friday',
  signers: [{ name: 'Asha' }, { name: 'रवि', signed: true }],
  places: [
    { page: 1, kind: 'signature', signer: 0, x: 0.1, y: 0.8, w: 0.3, h: 0.05 },
    { page: 2, kind: 'signature', signer: 1, x: 0.1, y: 0.8, w: 0.3, h: 0.05 },
  ],
}

describe('a request for signatures', () => {
  it('survives being written and read', () => {
    expect(parseRequest(JSON.stringify(good))).toEqual(good)
    expect(waitingFor(good)).toEqual(['Asha'])
  })

  it('keeps nothing it does not know', () => {
    expect(parseRequest(JSON.stringify({ ...good, script: 'x', signers: good.signers.map((s) => ({ ...s, extra: 1 })) }))).toEqual(good)
  })

  it.each([
    ['not text', 5],
    ['not JSON', '{'],
    ['another version', JSON.stringify({ ...good, v: 2 })],
    ['nobody', JSON.stringify({ ...good, signers: [] })],
    ['a nameless person', JSON.stringify({ ...good, signers: [{ name: ' ' }, { name: 'B' }] })],
    ['a place for someone who is not there', JSON.stringify({ ...good, places: [{ ...good.places[0], signer: 2 }] })],
    ['a place outside the page', JSON.stringify({ ...good, places: [{ ...good.places[0], x: 4 }] })],
    ['an unknown kind of place', JSON.stringify({ ...good, places: [{ ...good.places[0], kind: 'html' }] })],
    ['no page', JSON.stringify({ ...good, places: [{ ...good.places[0], page: 0 }] })],
    ['a message that is too long', JSON.stringify({ ...good, message: 'x'.repeat(501) })],
  ])('is refused with %s', (_, text) => expect(parseRequest(text)).toBeNull())

  it('is complete when everyone has a name of their own and a signature', () => {
    expect(isComplete(good)).toBe(true)
    expect(isComplete({ ...good, signers: [{ name: 'Asha' }, { name: ' asha ' }] })).toBe(false)
    expect(isComplete({ ...good, places: good.places.slice(0, 1) })).toBe(false)
  })
})
