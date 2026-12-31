import { describe, expect, it } from 'vitest'
import { isEditableExamTarget } from './examKeyboard'

function getTarget(markup: string): HTMLElement {
  const container = document.createElement('div')
  container.innerHTML = markup
  const target = container.querySelector<HTMLElement>('[data-test-target]')
  if (!target) throw new Error('Test target was not rendered')
  return target
}

describe('exam keyboard shortcut targets', () => {
  it('does not classify ordinary page content as editable', () => {
    expect(isEditableExamTarget(null)).toBe(false)
    expect(isEditableExamTarget(getTarget('<main data-test-target>Question text</main>'))).toBe(false)
  })

  it.each([
    '<input data-test-target />',
    '<textarea data-test-target></textarea>',
    '<select data-test-target><option>One</option></select>',
    '<div role="textbox" data-test-target></div>',
    '<div role="combobox" data-test-target></div>',
    '<div role="listbox" data-test-target></div>',
    '<div contenteditable="true"><span data-test-target>Editor text</span></div>',
    '<div contenteditable="plaintext-only" data-test-target>Editor text</div>',
    '<div contenteditable="false"><input data-test-target /></div>',
  ])('ignores editable control: %s', markup => {
    expect(isEditableExamTarget(getTarget(markup))).toBe(true)
  })

  it('respects a non-editable contenteditable boundary', () => {
    const target = getTarget(
      '<div contenteditable="true"><span contenteditable="false" data-test-target>Label</span></div>'
    )
    expect(isEditableExamTarget(target)).toBe(false)
  })
})
