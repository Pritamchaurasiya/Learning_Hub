/**
 * Returns whether an exam keyboard shortcut should leave the focused control alone.
 * This prevents navigation shortcuts from stealing input from form controls,
 * custom text-entry widgets, rich-text editors, and IME composition.
 */
export function isEditableExamTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (
    target.closest(
      'input, textarea, select, [role="textbox"], [role="combobox"], [role="listbox"], .cm-editor'
    )
  )
    return true

  if (target.isContentEditable) return true

  const contentEditableBoundary = target.closest('[contenteditable]')
  return (
    contentEditableBoundary?.getAttribute('contenteditable')?.toLowerCase() !== 'false' &&
    contentEditableBoundary !== null
  )
}
