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
  return (words?.[text] ?? text).replace(/\{(\w+)\}/g, (all, name: string) => String(values[name] ?? all))
}

export function pickLanguage(saved: string | null, wanted: readonly string[]): Lang {
  const known = (code: string | null | undefined) => LANGUAGES.find((l) => l.code === code)?.code
  return known(saved) ?? wanted.map((w) => known(w.split('-')[0]!.toLowerCase())).find(Boolean) ?? 'en'
}
