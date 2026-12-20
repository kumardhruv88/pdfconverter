/** Product naming lives here so a rename touches one place (plus README and tools.json `product`). */
export const site = {
  name: process.env.NEXT_PUBLIC_SITE_NAME ?? 'Quire',
  tagline: 'Every PDF tool, one quiet workspace.',
  sourceUrl: 'https://github.com/kumardhruv88/pdfconverter',
  apiUrl: process.env.NEXT_PUBLIC_API_URL ?? '',
  /** Empty apiUrl = static-only mode: only client-side tools are shown. */
  get staticOnly() {
    return this.apiUrl === ''
  },
} as const
