import { fireEvent, render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { EbookHighlight, EbookSettings } from '../../types/ebook'
import { EbookViewer } from './EbookViewer'

const settings: EbookSettings = {
  theme: 'light',
  fontFamily: 'inter',
  fontSize: 16,
  lineHeight: 1.7,
  contentWidth: 'normal',
  textAlign: 'left',
  bionicReading: false,
  ttsSpeed: 1,
  ttsVoice: null,
}

function findTextNode(root: HTMLElement, query: string): Text {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    if (node.textContent?.includes(query)) return node
  }
  throw new Error('Text node not found: ' + query)
}

describe('EbookViewer highlight anchoring', () => {
  it('highlights only the saved occurrence when a phrase appears more than once', () => {
    const content = 'First repeated phrase here. Second repeated phrase here.'
    const phrase = 'repeated phrase'
    const startOffset = content.lastIndexOf(phrase)
    const highlight: EbookHighlight = {
      id: 'highlight-second-occurrence',
      chapterId: 'chapter-1',
      text: phrase,
      color: 'coral',
      startOffset,
      endOffset: startOffset + phrase.length,
      createdAt: '2026-12-27T00:00:00.000Z',
    }

    const { container } = render(
      <EbookViewer
        contentMarkdown={content}
        settings={settings}
        highlights={[highlight]}
        onTextSelected={vi.fn()}
      />
    )

    const marks = container.querySelectorAll('mark')
    expect(marks).toHaveLength(1)
    expect(marks[0].textContent).toBe(phrase)
  })

  it('reports absolute visible-text offsets for a selection inside formatted text', () => {
    const content = 'Intro **bold selection** ending'
    const visibleText = 'Intro bold selection ending'
    const onTextSelected = vi.fn()
    const { container } = render(
      <EbookViewer
        contentMarkdown={content}
        settings={{ ...settings, bionicReading: true }}
        highlights={[]}
        onTextSelected={onTextSelected}
      />
    )

    const block = container.querySelector<HTMLElement>('[data-ebook-block]')
    expect(block).not.toBeNull()
    const startTextNode = findTextNode(block!, 'selec')
    const endTextNode = findTextNode(block!, 'tion')
    const selected = 'selection'
    const range = document.createRange()
    range.setStart(startTextNode, startTextNode.textContent!.indexOf('selec'))
    range.setEnd(endTextNode, endTextNode.textContent!.indexOf('tion') + 'tion'.length)
    Object.defineProperty(range, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        left: 10,
        width: 20,
        top: 30,
        right: 30,
        bottom: 40,
        height: 10,
        x: 10,
        y: 30,
        toJSON: () => ({}),
      }),
    })
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)

    fireEvent.mouseUp(block!)

    expect(onTextSelected).toHaveBeenCalledWith(
      expect.objectContaining({
        text: selected,
        startOffset: visibleText.indexOf(selected),
        endOffset: visibleText.indexOf(selected) + selected.length,
      })
    )
  })

  it('maps each list item to its visible-text offset', () => {
    const content = '- First item\n- Second target here'
    const onTextSelected = vi.fn()
    const { container } = render(
      <EbookViewer
        contentMarkdown={content}
        settings={settings}
        highlights={[]}
        onTextSelected={onTextSelected}
      />
    )
    const items = container.querySelectorAll<HTMLElement>('[data-ebook-block]')
    expect(items).toHaveLength(2)
    const textNode = findTextNode(items[1], 'Second target')
    const selected = 'target'
    const startInNode = textNode.textContent!.indexOf(selected)
    const range = document.createRange()
    range.setStart(textNode, startInNode)
    range.setEnd(textNode, startInNode + selected.length)
    Object.defineProperty(range, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        left: 10,
        width: 20,
        top: 30,
        right: 30,
        bottom: 40,
        height: 10,
        x: 10,
        y: 30,
        toJSON: () => ({}),
      }),
    })
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)

    fireEvent.mouseUp(items[1])

    const expectedStart = 'First item'.length + 1 + 'Second '.length
    expect(onTextSelected).toHaveBeenCalledWith(
      expect.objectContaining({
        text: selected,
        startOffset: expectedStart,
        endOffset: expectedStart + selected.length,
      })
    )
  })

  it('maps selections spanning separate content blocks to chapter offsets', () => {
    const onTextSelected = vi.fn()
    const { container } = render(
      <EbookViewer
        contentMarkdown={'First paragraph.\n\nSecond paragraph.'}
        settings={settings}
        highlights={[]}
        onTextSelected={onTextSelected}
      />
    )
    const blocks = container.querySelectorAll<HTMLElement>('[data-ebook-block]')
    expect(blocks).toHaveLength(2)

    const first = findTextNode(blocks[0], 'First')
    const second = findTextNode(blocks[1], 'Second')
    const range = document.createRange()
    range.setStart(first, 0)
    range.setEnd(second, second.textContent!.length)
    Object.defineProperty(range, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        left: 10,
        width: 20,
        top: 30,
        right: 30,
        bottom: 40,
        height: 10,
        x: 10,
        y: 30,
        toJSON: () => ({}),
      }),
    })
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)

    fireEvent.mouseUp(blocks[0])

    expect(onTextSelected).toHaveBeenCalledWith(
      expect.objectContaining({
        startOffset: 0,
        endOffset: 'First paragraph.'.length + 'Second paragraph.'.length,
      })
    )
  })
})
