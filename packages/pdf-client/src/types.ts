export type Progress = { kind: 'progress'; pct: number; stage: string }
export type Output = { name: string; bytes: Uint8Array; mime: string }
export type Result = { kind: 'result'; outputs: Output[] }
export type ProgressFn = (pct: number, stage: string) => void

export interface ClientTool<O = Record<string, unknown>> {
  id: string
  run(files: { name: string; bytes: ArrayBuffer }[], options: O, progress: ProgressFn): Promise<Output[]>
}

export class ToolError extends Error {
  constructor(public code: string, message?: string) {
    super(message ?? code)
  }
}
