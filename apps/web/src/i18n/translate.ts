export const LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'hi', name: 'हिन्दी' },
  { code: 'es', name: 'Español' },
  { code: 'fr', name: 'Français' },
  { code: 'de', name: 'Deutsch' },
  { code: 'pt', name: 'Português' },
] as const
export type Lang = (typeof LANGUAGES)[number]['code']
export type Dictionary = Record<string, string>

/** The English text is the key, so a missing translation shows English and never a code. */
export function translate(words: Dictionary | null, text: string, values: Record<string, string | number> = {}): string {
  const known = words?.[text]
  if (words && known === undefined) {
    // ready-made texts with numbers, such as "Page 3 of 9", are stored as "Page {1} of {2}"
    const numbers: string[] = []
    const pattern = words[text.replace(/\d+/g, (d) => `{${numbers.push(d)}}`)]
    if (numbers.length && pattern) return pattern.replace(/\{(\d+)\}/g, (_, i: string) => numbers[Number(i) - 1] ?? '')
  }
  return (known ?? text).replace(/\{(\w+)\}/g, (all, name: string) => String(values[name] ?? all))
}

export function pickLanguage(saved: string | null, wanted: readonly string[]): Lang {
  const known = (code: string | null | undefined) => LANGUAGES.find((l) => l.code === code)?.code
  return known(saved) ?? wanted.map((w) => known(w.split('-')[0]!.toLowerCase())).find(Boolean) ?? 'en'
}
