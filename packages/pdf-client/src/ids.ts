/**
 * Ids of browser-side tools. Import this (tiny) instead of index.ts, which pulls in pdf-lib.
 * pdf-to-jpg is rendered by the web app with pdf.js (it needs a canvas), not by this package.
 */
export const clientToolIds = ['merge', 'split', 'organize', 'rotate', 'jpg-to-pdf', 'page-numbers', 'watermark', 'crop', 'edit', 'sign', 'pdf-to-jpg'] as const
