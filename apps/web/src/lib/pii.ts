/** Personal data finder. The same rules as apps/backend/app/guardrails/pii.py, but on this device. */

export type Finding = { type: string; text: string; page: number }

export const PII_LABELS: Record<string, string> = {
  EMAIL: 'Email address',
  CREDIT_CARD: 'Card number',
  IBAN: 'Bank account (IBAN)',
  IN_PAN: 'PAN (India)',
  IN_AADHAAR: 'Aadhaar (India)',
  US_SSN: 'Social security number (US)',
  PHONE: 'Phone number',
  IP_ADDRESS: 'IP address',
}

function luhn(digits: string): boolean {
  let total = 0
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i])
    if (i % 2) d = d * 2 > 9 ? d * 2 - 9 : d * 2
    total += d
  }
  return total % 10 === 0
}

function iban(raw: string): boolean {
  const s = raw.replace(/ /g, '').toUpperCase()
  let rest = 0
  for (const c of s.slice(4) + s.slice(0, 4)) for (const d of String(parseInt(c, 36))) rest = (rest * 10 + Number(d)) % 97
  return rest === 1
}

const between = (min: number, max: number) => (d: string) => d.length >= min && d.length <= max

// specific rules first: a span belongs to the first rule that claims it
const RULES: [string, RegExp, ((digits: string, value: string) => boolean)?][] = [
  ['EMAIL', /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g],
  ['CREDIT_CARD', /\b\d(?:[ -]?\d){12,18}\b/g, (d) => between(13, 19)(d) && luhn(d)],
  ['IBAN', /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b/g, (_, v) => iban(v)],
  ['IN_PAN', /\b[A-Z]{5}\d{4}[A-Z]\b/g],
  ['IN_AADHAAR', /\b[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}\b/g],
  ['US_SSN', /\b(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g],
  ['IP_ADDRESS', /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g],
  ['PHONE', /(?<!\w)(?:\+\d{1,3}[ -]?)?(?:\(\d{2,4}\)[ -]?)?\d{3,5}[ -]?\d{3,5}(?:[ -]?\d{2,4})?(?!\w)/g, between(8, 15)],
]

export function findPii(pages: string[]): Finding[] {
  return pages.flatMap((text, p) => {
    const found: (Finding & { start: number; end: number })[] = []
    for (const [type, pattern, check] of RULES) {
      for (const m of text.matchAll(pattern)) {
        const [start, end] = [m.index, m.index + m[0].length]
        if (found.some((f) => start < f.end && end > f.start)) continue
        if (check && !check(m[0].replace(/\D/g, ''), m[0])) continue
        found.push({ type, text: m[0], page: p + 1, start, end })
      }
    }
    return found.sort((a, b) => a.start - b.start).map(({ type, text: t, page }) => ({ type, text: t, page }))
  })
}

const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu, '')

/** Which of these are still readable in the text, whatever the spacing? Used to double-check a redaction. */
export function stillThere(pages: string[], wanted: string[]): string[] {
  const text = bare(pages.join(' '))
  // short words turn up by accident once spaces are gone, so only longer values are checked
  return wanted.filter((w) => bare(w).length >= 6 && text.includes(bare(w)))
}
