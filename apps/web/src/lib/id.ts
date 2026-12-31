/** A random id. crypto.randomUUID is missing on pages opened over plain http, such as a phone on the home network. */
export function newId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
}
