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
      () =>
        ({
          top: containerTop,
          bottom: containerTop + 1000,
          left: 0,
          right: 600,
          width: 600,
          height: 1000,
          x: 0,
          y: containerTop,
          toJSON: () => ({}),
        }) as DOMRect
    )
    const onReadingProgress = vi.fn()

    const { unmount } = render(
      <EbookViewer
        contentMarkdown="# Chapter\n\nA long chapter."
        settings={settings}
        highlights={[]}
        onTextSelected={vi.fn()}
        onReadingProgress={onReadingProgress}
      />
    )

    await waitFor(() => expect(onReadingProgress).toHaveBeenLastCalledWith(60))

    containerTop = -200
    fireEvent.scroll(window)
    await waitFor(() => expect(onReadingProgress).toHaveBeenLastCalledWith(100))

    unmount()
    rect.mockRestore()
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: originalInnerHeight,
    })
  })
})
