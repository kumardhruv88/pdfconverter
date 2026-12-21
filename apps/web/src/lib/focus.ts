/**
 * Keeps keyboard and screen reader users in place when the control they used disappears: focuses the
 * match nearest to `index` after React has drawn the change, or the container itself.
 */
export function focusSoon(container: HTMLElement | null, selector?: string, index = 0): void {
  requestAnimationFrame(() => {
    if (!container?.isConnected) return
    const found = selector ? container.querySelectorAll<HTMLElement>(selector) : []
    ;(found[Math.min(index, found.length - 1)] ?? container).focus()
  })
}
