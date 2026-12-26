/**
 * Calculates how much of a document is traversed by the viewport.
 * The whole passage counts as read only when its bottom reaches the viewport.
 */
export function calculateReadingProgressPercent(
  containerTop: number,
  containerHeight: number,
  viewportHeight: number
): number {
  if (
    !Number.isFinite(containerTop) ||
    !Number.isFinite(containerHeight) ||
    !Number.isFinite(viewportHeight) ||
    containerHeight <= 0 ||
    viewportHeight <= 0
  ) {
    return 0
  }

  const progress = Math.max(0, Math.min(1, (viewportHeight - containerTop) / containerHeight))
  return Math.round(progress * 1000) / 10
}
