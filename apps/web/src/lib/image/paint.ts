import { fromPixels, newCanvas, pen, pixelsOf } from './canvas'
import { adjust, type Look } from './pixels'

/** What the tools draw. The preview and the finished file use the same code, so they look the same. */

type Canvas = HTMLCanvasElement
export type Area = { x: number; y: number; w: number; h: number } // fractions of the picture

export function crop(c: Canvas, box: Area): Canvas {
  const [x, y] = [Math.round(box.x * c.width), Math.round(box.y * c.height)]
  const out = newCanvas(Math.max(1, Math.round(box.w * c.width)), Math.max(1, Math.round(box.h * c.height)))
  pen(out).drawImage(c, -x, -y)
  return out
}

export function rotate(c: Canvas, angle: number): Canvas {
  const side = angle % 180 !== 0
  const out = side ? newCanvas(c.height, c.width) : newCanvas(c.width, c.height)
  const ctx = pen(out)
  ctx.translate(out.width / 2, out.height / 2)
  ctx.rotate((angle * Math.PI) / 180)
  ctx.drawImage(c, -c.width / 2, -c.height / 2)
  return out
}

export type RotateOptions = { angle?: number; only?: 'all' | 'landscape' | 'portrait' }
export const rotatePicture = (c: Canvas, { angle = 90, only = 'all' }: RotateOptions): Canvas =>
  only === 'all' || (only === 'landscape') === c.width > c.height ? rotate(c, angle) : c

export type MarkOptions = {
  text?: string
  logo?: Canvas
  position?: 'center' | 'tiled' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
  size?: number // percent of the picture's width
  opacity?: number
  rotation?: number
  color?: string
}

export function watermark(c: Canvas, o: MarkOptions): Canvas {
  const { text = '', logo, position = 'bottom-right', size = 30, opacity = 0.5, rotation = 0, color = '#ffffff' } = o
  const ctx = pen(c)
  ctx.save()
  const w = (c.width * size) / 100
  let h: number
  if (logo) h = (w * logo.height) / logo.width
  else {
    ctx.font = '600 100px system-ui, sans-serif'
    const px = (100 * w) / Math.max(1, ctx.measureText(text).width)
    ctx.font = `600 ${px}px system-ui, sans-serif`
    h = px
  }
  ctx.globalAlpha = opacity
  ctx.fillStyle = color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  // readable on light and on dark pictures
  ctx.shadowColor = logo ? 'transparent' : 'rgb(0 0 0 / 0.45)'
  ctx.shadowBlur = h * 0.08
  const put = (x: number, y: number) => {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate((rotation * Math.PI) / 180)
    if (logo) ctx.drawImage(logo, -w / 2, -h / 2, w, h)
    else ctx.fillText(text, 0, 0)
    ctx.restore()
  }
  const turn = (Math.abs(rotation) * Math.PI) / 180
  const bw = w * Math.abs(Math.cos(turn)) + h * Math.abs(Math.sin(turn))
  const bh = w * Math.abs(Math.sin(turn)) + h * Math.abs(Math.cos(turn))
  const gap = Math.min(c.width, c.height) * 0.03
  if (position === 'tiled') {
    const [dx, dy] = [bw * 1.4, bh + Math.max(h * 1.5, bh * 0.5)]
    for (let row = 0, y = dy / 2; y < c.height + dy; y += dy, row++) for (let x = row % 2 ? 0 : dx / 2; x < c.width + dx; x += dx) put(x, y)
  } else if (position === 'center') put(c.width / 2, c.height / 2)
  else put(position.endsWith('left') ? gap + bw / 2 : c.width - gap - bw / 2, position.startsWith('top') ? gap + bh / 2 : c.height - gap - bh / 2)
  ctx.restore()
  return c
}

export type MemeOptions = { top?: string; bottom?: string; size?: number; capitals?: boolean }

/** Breaks a text into lines that fit. */
export function wrap(text: string, fits: (line: string) => boolean): string[] {
  const lines: string[] = []
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = lines.at(-1)
    if (last !== undefined && fits(`${last} ${word}`)) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }
  return lines
}

export function meme(c: Canvas, { top = '', bottom = '', size = 10, capitals = true }: MemeOptions): Canvas {
  const ctx = pen(c)
  ctx.save()
  const px = (c.width * size) / 100
  ctx.font = `900 ${px}px Impact, Haettenschweiler, "Arial Narrow Bold", "Anton", system-ui, sans-serif`
  ctx.textAlign = 'center'
  ctx.lineJoin = 'round'
  ctx.lineWidth = px * 0.16
  ctx.strokeStyle = '#000'
  ctx.fillStyle = '#fff'
  const lines = (t: string) => wrap(capitals ? t.toLocaleUpperCase() : t, (l) => ctx.measureText(l).width < c.width * 0.94)
  const put = (line: string, y: number) => {
    ctx.strokeText(line, c.width / 2, y, c.width * 0.97)
    ctx.fillText(line, c.width / 2, y, c.width * 0.97)
  }
  ctx.textBaseline = 'top'
  lines(top).forEach((l, i) => put(l, px * (0.25 + i * 1.12)))
  ctx.textBaseline = 'bottom'
  lines(bottom).reverse().forEach((l, i) => put(l, c.height - px * (0.2 + i * 1.12)))
  ctx.restore()
  return c
}

export type BlurOptions = { boxes?: Area[]; look?: 'blur' | 'pixels'; round?: boolean }

/** Shrinks the area to a few dots and draws those back: what was there is gone and can't be worked out again. */
export function hide(c: Canvas, { boxes = [], look = 'blur', round = true }: BlurOptions): Canvas {
  const ctx = pen(c)
  for (const b of boxes) {
    const [x, y, w, h] = [b.x * c.width, b.y * c.height, Math.max(1, b.w * c.width), Math.max(1, b.h * c.height)]
    const across = 7
    const tiny = newCanvas(w >= h ? across : Math.max(2, (across * w) / h), h >= w ? across : Math.max(2, (across * h) / w))
    const area = newCanvas(w, h)
    pen(area).drawImage(c, -x, -y)
    // average the pixels properly: a single big step would only pick some of them
    let from = area
    while (from.width > tiny.width * 2 && from.height > tiny.height * 2) {
      const half = newCanvas(from.width / 2, from.height / 2)
      pen(half).drawImage(from, 0, 0, half.width, half.height)
      from = half
    }
    pen(tiny).drawImage(from, 0, 0, tiny.width, tiny.height)
    ctx.save()
    ctx.beginPath()
    if (round) ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2)
    else ctx.rect(x, y, w, h)
    ctx.clip()
    ctx.imageSmoothingEnabled = look === 'blur'
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(tiny, x, y, w, h)
    ctx.restore()
  }
  return c
}

/** `size` is the height of a letter as a share of the picture's width. */
export type PhotoText = Area & { id: number; text: string; size: number; color: string }
export type PhotoWork = { look?: Look; turns?: number; flip?: boolean; frame?: number; frameColor?: string; texts?: PhotoText[] }

export const PHOTO_FONT = '600 {px}px system-ui, "Segoe UI Emoji", "Noto Color Emoji", sans-serif'

export function photo(source: Canvas, { look = {}, turns = 0, flip, frame = 0, frameColor = '#ffffff', texts = [] }: PhotoWork): Canvas {
  let c = turns % 4 ? rotate(source, (turns % 4) * 90) : source
  if (flip) {
    const mirrored = newCanvas(c.width, c.height)
    const ctx = pen(mirrored)
    ctx.translate(c.width, 0)
    ctx.scale(-1, 1)
    ctx.drawImage(c, 0, 0)
    c = mirrored
  }
  const p = pixelsOf(c)
  adjust(p, look)
  c = fromPixels(p)
  const ctx = pen(c)
  ctx.textBaseline = 'middle'
  for (const t of texts) {
    const px = t.size * c.width
    ctx.font = PHOTO_FONT.replace('{px}', String(px))
    ctx.fillStyle = t.color
    ctx.fillText(t.text, t.x * c.width, (t.y + t.h / 2) * c.height)
  }
  if (!frame) return c
  const edge = Math.round((Math.min(c.width, c.height) * frame) / 100)
  const framed = newCanvas(c.width + edge * 2, c.height + edge * 2)
  pen(framed).fillStyle = frameColor
  pen(framed).fillRect(0, 0, framed.width, framed.height)
  pen(framed).drawImage(c, edge, edge)
  return framed
}
