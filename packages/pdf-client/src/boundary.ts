import { ToolError } from './types'

export type { PdfApi } from './api'

/**
 * Comlink only carries an Error's name, message and stack across the worker boundary, so our
 * `code` would be lost. Send it as the name; `fromWorker` restores it on the other side.
 */
export async function toBoundary<T>(work: Promise<T>): Promise<T> {
  try {
    return await work
  } catch (e) {
    if (e instanceof ToolError) throw Object.assign(new Error(e.message), { name: `ToolError:${e.code}` })
    throw e
  }
}

export async function fromWorker<T>(call: Promise<T>): Promise<T> {
  try {
    return await call
  } catch (e) {
    const { name, message } = e as Error
    if (name?.startsWith('ToolError:')) throw new ToolError(name.slice('ToolError:'.length), message)
    throw e
  }
}
