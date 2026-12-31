/**
 * Ids of browser-side tools. Import this (tiny) instead of index.ts, which pulls in pdf-lib.
 * The web app itself runs the second row, because those need pdf.js or a canvas.
 */
export const clientToolIds = [
  'merge', 'split', 'organize', 'rotate', 'jpg-to-pdf', 'page-numbers', 'watermark', 'crop', 'edit', 'sign', 'forms',
  'pdf-to-jpg', 'scan-to-pdf', 'compare', 'summarize', 'chat', 'pii-scan',
  'compress-image', 'resize-image', 'crop-image', 'image-to-jpg', 'jpg-to-image', 'edit-image', 'upscale-image', 'remove-background',
  'watermark-image', 'meme', 'rotate-image', 'blur-faces',
] as const
