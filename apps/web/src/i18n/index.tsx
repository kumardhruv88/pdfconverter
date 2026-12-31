'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { LANGUAGES, pickLanguage, translate, type Dictionary, type Lang } from './translate'

const KEY = 'quire.language'
const load: Record<Exclude<Lang, 'en'>, () => Promise<{ default: Dictionary }>> = {
  hi: () => import('./hi.json'),
  es: () => import('./es.json'),
  fr: () => import('./fr.json'),
  de: () => import('./de.json'),
  pt: () => import('./pt.json'),
}

type State = { lang: Lang; setLang: (lang: Lang) => void; t: (text: string, values?: Record<string, string | number>) => string }
const Context = createContext<State>({ lang: 'en', setLang: () => {}, t: (text, values) => translate(null, text, values) })

/** Pages are built in English. Another language is swapped in after loading, only its own file is fetched. */
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [{ lang, words }, setState] = useState<{ lang: Lang; words: Dictionary | null }>({ lang: 'en', words: null })

  const show = useCallback(async (next: Lang) => {
    try {
      const words = next === 'en' ? null : (await load[next]()).default
      setState({ lang: next, words })
      document.documentElement.lang = next
    } catch {
      // offline and never loaded before: stay with the current language
    }
  }, [])

  useEffect(() => {
    let saved: string | null = null
    try {
      saved = localStorage.getItem(KEY)
    } catch {
      // storage can be switched off
    }
    void show(pickLanguage(saved, navigator.languages))
  }, [show])

  const value = useMemo<State>(
    () => ({
      lang,
      setLang: (next) => {
        try {
          localStorage.setItem(KEY, next)
        } catch {
          // then it lasts until the tab is closed
        }
        void show(next)
      },
      t: (text, values) => translate(words, text, values),
    }),
    [lang, words, show],
  )
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export const useT = () => useContext(Context)

/** For pages that are rendered at build time. */
export function T({ children }: { children: string }) {
  return <>{useT().t(children)}</>
}

export function LanguagePicker() {
  const { lang, setLang, t } = useT()
  return (
    <select
      aria-label={t('Language')}
      value={lang}
      onChange={(e) => setLang(e.target.value as Lang)}
      className="rounded-full border border-rule bg-sheet px-3 py-1.5 text-sm text-ink-2 hover:border-ink-2 hover:text-ink"
    >
      {LANGUAGES.map((l) => <option key={l.code} value={l.code} lang={l.code}>{l.name}</option>)}
    </select>
  )
}
