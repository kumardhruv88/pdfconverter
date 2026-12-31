declare module 'utif2' {
  type Page = { width: number; height: number; data: Uint8Array; t256?: number[] }
  const UTIF: { decode(b: ArrayBuffer): Page[]; decodeImage(b: ArrayBuffer, page: Page): void; toRGBA8(page: Page): Uint8Array; encodeImage(rgba: ArrayBuffer, w: number, h: number): ArrayBuffer }
  export default UTIF
}
