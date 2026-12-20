/** Reads the EXIF orientation (1-8) from JPEG bytes. Returns 1 when absent. */
export function jpegOrientation(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return 1
  let offset = 2
  while (offset + 4 <= view.byteLength) {
    const marker = view.getUint16(offset)
    const size = view.getUint16(offset + 2)
    if (marker === 0xffe1 && view.getUint32(offset + 4) === 0x45786966) {
      const tiff = offset + 10
      const little = view.getUint16(tiff) === 0x4949
      const ifd = tiff + view.getUint32(tiff + 4, little)
      const entries = view.getUint16(ifd, little)
      for (let i = 0; i < entries; i++) {
        const entry = ifd + 2 + i * 12
        if (entry + 10 > view.byteLength) return 1
        if (view.getUint16(entry, little) === 0x0112) return view.getUint16(entry + 8, little)
      }
      return 1
    }
    if ((marker & 0xff00) !== 0xff00) return 1
    offset += 2 + size
  }
  return 1
}
