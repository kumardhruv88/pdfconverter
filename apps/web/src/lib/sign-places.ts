import { parseRequest, REQUEST_KEY, type PlaceKind, type SignRequest } from '@quire/pdf-client/sign-request'
import type { Box } from './boxes'

export const PLACE_LABELS: Record<PlaceKind, string> = { signature: 'Sign here', name: 'Name', date: 'Date' }

/** The request in what pdf.js calls the document information. It keeps fields it does not know in a Map. */
export function requestFromInfo(info: object): SignRequest | null {
  const { Custom } = info as { Custom?: unknown }
  return Custom instanceof Map ? parseRequest(Custom.get(REQUEST_KEY)) : null
}

type Size = { width: number; height: number }

/** Largest size at which a picture fits a place, standing on its bottom edge, in the middle. */
export function fitPicture(place: Box, picture: Size, page: Size): Box {
  const [W, H] = [place.w * page.width, place.h * page.height]
  const k = Math.min(W / picture.width, H / picture.height)
  const w = (picture.width * k) / page.width
  const h = (picture.height * k) / page.height
  return { x: place.x + (place.w - w) / 2, y: place.y + place.h - h, w, h }
}

/** Text size for a place (an average letter is about half the size wide), and where the text starts. */
export function fitText(place: Box, text: string, page: Size): { size: number; y: number } {
  const wide = (place.w * page.width) / (Math.max(3, text.length) * 0.55)
  const high = (place.h * page.height) / 1.25
  const size = Math.max(6, Math.floor(Math.min(14, wide, high)))
  const h = (size * 1.25) / page.height
  return { size, y: Math.max(0, Math.min(1 - h, place.y + (place.h - h) / 2)) }
}
