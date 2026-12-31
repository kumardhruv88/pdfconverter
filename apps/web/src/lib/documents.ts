/** Several PDFs searched as one: a page of the whole pile <-> a page of one document. */
export type Doc = { name: string; pages: string[] }

export const allPages = (docs: Doc[]): string[] => docs.flatMap((d) => d.pages)

export function whereIs(docs: Doc[], page: number): { name: string; page: number } {
  let left = page
  for (const d of docs) {
    if (left <= d.pages.length) return { name: d.name, page: left }
    left -= d.pages.length
  }
  return { name: '', page }
}
