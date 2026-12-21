// Indic vowel signs are combining marks, so \p{M} has to count as part of a word
const WORD = /[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu

const STOP = new Set(
  ('a an and are as at be been but by can could did do does for from had has have he her his how i if in into is it its may more most must no not of on or our ' +
    'shall she should so some such than that the their them then there these they this those to under was we were what when where which who will with would you your').split(' '),
)

/** Lower-case content words, with a light plural/verb ending trim so "payments" finds "payment". */
export function terms(text: string): string[] {
  return (text.toLowerCase().match(WORD) ?? [])
    .filter((w) => !STOP.has(w) && (w.length > 1 || /\d/.test(w)))
    .map(stemWord)
}

function stemWord(w: string): string {
  if (!/^[a-z]+$/.test(w) || w.length < 5) return w
  const s = w.replace(/(?:ations?|ing|ed|ly|ies|es|s)$/, '')
  return s.length >= 3 ? s : w
}

export function sentences(text: string): string[] {
  return text
    .split(/\n{2,}/)
    .flatMap((p) => p.split(/(?<=[.!?。।])(?<!\b(?:[A-Z]|Mr|Mrs|Ms|Dr|No|Inc|Ltd|vs|etc|e\.g|i\.e)\.)\s+/u))
    .map((s) => s.trim())
    .filter(Boolean)
}
