import registry from '../tools.json' with { type: 'json' }

export type Runtime = 'client' | 'server' | 'hybrid'
export type Queue = 'pdf' | 'office' | 'ocr' | 'render' | 'ai' | null

export interface ToolDef {
  id: string
  name: string
  category: string
  runtime: Runtime
  queue: Queue
  accepts: string[]
  produces: string
  multiFile: 'none' | 'ordered' | 'batch'
  phase: number
  agentCallable: boolean
  mcpExposed: boolean
  summary: string
  keywords: string[]
  options: Record<string, unknown>
}

export const tools = registry.tools as ToolDef[]
export const categories = registry.categories
export const fileTypes = registry.types as Record<string, string[]>

export const getTool = (id: string): ToolDef | undefined => tools.find((t) => t.id === id)

/** Map a MIME type to registry type ids (e.g. application/pdf -> ["pdf"]). */
export const typesForMime = (mime: string): string[] =>
  Object.entries(fileTypes)
    .filter(([, mimes]) => mimes.includes(mime))
    .map(([id]) => id)

/** Tools that can take a file of this MIME type as input. Powers the Desk's suggestions. */
export const toolsForMime = (mime: string): ToolDef[] => {
  const ts = typesForMime(mime)
  return tools.filter((t) => t.accepts.some((a) => ts.includes(a)))
}
