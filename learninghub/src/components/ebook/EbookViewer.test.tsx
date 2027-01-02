import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, waitFor } from '../../test/test-utils'
import { EbookViewer } from './EbookViewer'
import type { EbookSettings } from '../../types/ebook'

const settings: EbookSettings = {
  theme: 'sepia',
  fontFamily: 'merriweather',
  fontSize: 18,
  lineHeight: 1.7,
  contentWidth: 'normal',
  textAlign: 'left',
  bionicReading: false,
  ttsSpeed: 1,
  ttsVoice: null,
}

describe('EbookViewer reading progress', () => {
  it('reports visible chapter progress and updates it while the reader scrolls', async () => {
    let containerTop = 200
    const originalInnerHeight = window.innerHeight
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
      configurable: true,
      value: 1000,
    })
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: HTMLElement) {
        if (this.id === 'main-content') {
          return {
            top: 0,
            bottom: 800,
            left: 0,
            right: 600,
            width: 600,
            height: 800,
            x: 0,
            y: 0,
            toJSON: () => ({}),
          } as DOMRect
        }
        return {
          top: containerTop,
          bottom: containerTop + 1000,
          left: 0,
          right: 600,
          width: 600,
          height: 1000,
          x: 0,
          y: containerTop,
          toJSON: () => ({}),
        } as DOMRect
      }
    )
    const onReadingProgress = vi.fn()

    const { unmount } = render(
      <div id="main-content">
        <EbookViewer
          contentMarkdown="# Chapter\n\nA long chapter."
          settings={settings}
          highlights={[]}
          onTextSelected={vi.fn()}
          onReadingProgress={onReadingProgress}
        />
      </div>
    )
    const scrollPane = document.getElementById('main-content')
    expect(scrollPane).not.toBeNull()

    await waitFor(() => expect(onReadingProgress).toHaveBeenLastCalledWith(60))

    containerTop = -200
    if (!scrollPane) throw new Error('Reader scroll pane did not render')
    fireEvent.scroll(scrollPane)
    await waitFor(() => expect(onReadingProgress).toHaveBeenLastCalledWith(100))

    unmount()
    rect.mockRestore()
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: originalInnerHeight,
    })
  })
})
