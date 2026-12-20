import type { NextConfig } from 'next'

// Static export: deploys to Vercel, or to any static host (ADR-0004).
const config: NextConfig = {
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  transpilePackages: ['@quire/tool-registry', '@quire/pdf-client', '@quire/ui'],
  reactStrictMode: true,
}

export default config
