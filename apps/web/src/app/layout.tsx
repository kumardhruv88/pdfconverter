import type { Metadata, Viewport } from 'next'
import { Instrument_Sans, Instrument_Serif, JetBrains_Mono } from 'next/font/google'
import '@quire/ui/tokens.css'
import './globals.css'
import { FilesProvider } from '@/components/files-provider'
import { Offline } from '@/components/offline'
import { SiteFooter } from '@/components/site-footer'
import { SiteHeader } from '@/components/site-header'
import { LanguageProvider, T } from '@/i18n'
import { site } from '@/lib/site'

// next/font downloads fonts at build time and serves them from our own domain (no runtime Google call).
const sans = Instrument_Sans({ subsets: ['latin'], variable: '--font-sans-ui', display: 'swap' })
const serif = Instrument_Serif({ subsets: ['latin'], weight: '400', variable: '--font-serif', display: 'swap' })
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono-ui', display: 'swap' })

export const metadata: Metadata = {
  title: { default: `${site.name} — ${site.tagline}`, template: `%s · ${site.name}` },
  description: 'Merge, split, compress, convert, sign, OCR and chat with PDFs. Free, open source and private by default.',
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f5f2ea' },
    { media: '(prefers-color-scheme: dark)', color: '#111317' },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable} ${mono.variable}`}>
      <body className="min-h-dvh">
        <LanguageProvider>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3">
          <T>Skip to content</T>
        </a>
        <FilesProvider>
          <SiteHeader />
          <main id="main" className="mx-auto max-w-6xl px-5">
            {children}
          </main>
          <SiteFooter />
          <Offline />
        </FilesProvider>
        </LanguageProvider>
      </body>
    </html>
  )
}
