import type { MetadataRoute } from 'next'
import { site } from '@/lib/site'

export const dynamic = 'force-static'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${site.name} — ${site.tagline}`,
    short_name: site.name,
    description: 'PDF tools that work on your device, also without internet.',
    start_url: '/',
    display: 'standalone',
    background_color: '#f6f8fd',
    theme_color: '#f6f8fd',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    // "Open with" in the computer's file manager, once installed
    file_handlers: [{ action: '/', accept: { 'application/pdf': ['.pdf'] } }],
  }
}
