import type { Metadata, Viewport } from 'next'
import { Anek_Devanagari, Anek_Latin, Instrument_Sans } from 'next/font/google'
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
const display = Anek_Latin({ subsets: ['latin'], axes: ['wdth'], variable: '--font-anek', display: 'swap' })
// only fetched by browsers that show Hindi
const hindi = Anek_Devanagari({ subsets: ['devanagari'], variable: '--font-anek-hindi', display: 'swap', preload: false })

export const metadata: Metadata = {
  title: { default: `${site.name} — ${site.tagline}`, template: `%s · ${site.name}` },
  description: 'Merge, split, compress, convert, sign, OCR and chat with PDFs. Free, open source and private by default.',
}

export const viewport: Viewport = {
  themeColor: '#f6f8fd',
  colorScheme: 'light',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable} ${hindi.variable}`}>
      <body className="min-h-dvh">
        <LanguageProvider>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3">
          <T>Skip to content</T>
        </a>
        <FilesProvider>
          <SiteHeader />
          <main id="main" className="mx-auto max-w-7xl overflow-x-clip px-5 sm:px-8">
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
