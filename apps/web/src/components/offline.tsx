'use client'

import { useEffect } from 'react'

/** Keeps a copy of the site, so the tools that run on the device also work without internet. */
export function Offline() {
  useEffect(() => {
    const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator) || saving) return
    const start = () => void navigator.serviceWorker.register('/sw.js').catch(() => {})
    // after the page itself has loaded, so the download never slows it down
    if (document.readyState === 'complete') start()
    else window.addEventListener('load', start, { once: true })
    return () => window.removeEventListener('load', start)
  }, [])
  return null
}
