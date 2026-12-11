/** Section-level reader position, as recorded by the adapter from the renderer's relocate. */
export interface PagePos {
  index: number
  page?: number
  fraction: number
}

/** Renderer reasons that mean the reader's own gesture turned the page. */
export const USER_REASONS: readonly string[] = ['page', 'snap', 'scroll']

/** Fraction changes at or below this are treated as the same position. */
const FRACTION_EPSILON = 1e-3

/**
 * True when the reader's own gesture changed the section or the page.
 * A tap or a small drag that snaps back to the same page is not a move.
 */
export function isUserMove(prev: PagePos, next: PagePos, reason: string | undefined): boolean {
  if (!USER_REASONS.includes(reason ?? '')) return false
  if (next.index !== prev.index) return true
  if (next.page !== undefined) return next.page !== prev.page
  return Math.abs(next.fraction - prev.fraction) > FRACTION_EPSILON
}
