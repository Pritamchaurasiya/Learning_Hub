import { bookBlocks } from '../../utils/bookPassages'
import { useRef, useMemo } from 'react'
import type { EbookSettings, EbookHighlight } from '../../types/ebook'

interface Props {
  contentMarkdown: string
  settings: EbookSettings
  highlights: EbookHighlight[]
  currentTTSSentence?: number
  onTextSelected: (
    selection: {
      text: string
      x: number
      y: number
      startOffset: number
      endOffset: number
    } | null
  ) => void
}

const INLINE_TOKEN_REGEX = /(\*\*[^*]+\*\*|\*[^*]+\*|\x60[^\x60]+\x60|\$[^$]+\$)/g

const HIGHLIGHT_CLASSES: Record<string, string> = {
  yellow: 'bg-amber-300/50 dark:bg-amber-400/30 text-amber-950 dark:text-amber-100',
  green: 'bg-emerald-300/50 dark:bg-emerald-400/30 text-emerald-950 dark:text-emerald-100',
  blue: 'bg-sky-300/50 dark:bg-sky-400/30 text-sky-950 dark:text-sky-100',
  coral: 'bg-rose-300/50 dark:bg-rose-400/30 text-rose-950 dark:text-rose-100',
  purple: 'bg-purple-300/50 dark:bg-purple-400/30 text-purple-950 dark:text-purple-100',
}

function stripInlineFormatting(text: string): string {
  return text
    .split(INLINE_TOKEN_REGEX)
    .map(part => {
      if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
        return stripInlineFormatting(part.slice(2, -2))
      }
      if (part.startsWith('*') && part.endsWith('*') && part.length >= 2) {
        return stripInlineFormatting(part.slice(1, -1))
      }
      if (
        (part.startsWith(String.fromCharCode(96)) && part.endsWith(String.fromCharCode(96))) ||
        (part.startsWith('$') && part.endsWith('$'))
      ) {
        return part.slice(1, -1)
      }
      return part
    })
    .join('')
}

function getHighlightableBlockText(block: string): string | null {
  if (
    block === '---' ||
    block.startsWith(String.fromCharCode(96).repeat(3)) ||
    (block.startsWith('$$') && block.endsWith('$$'))
  ) {
    return null
  }
  if (block.startsWith('# ')) return stripInlineFormatting(block.slice(2))
  if (block.startsWith('## ')) return stripInlineFormatting(block.slice(3))
  if (block.startsWith('### ')) return stripInlineFormatting(block.slice(4))
  if (block.startsWith('> ')) {
    return stripInlineFormatting(
      block
        .split('\n')
        .map(line => line.replace(/^>\s?/, ''))
        .join(' ')
    )
  }

  const lines = block
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
  const isUnorderedList =
    lines.length > 0 && lines.every(line => line.startsWith('- ') || line.startsWith('* '))
  if (isUnorderedList) {
    return lines.map(line => stripInlineFormatting(line.replace(/^[-*]\s+/, ''))).join('\n')
  }
  const isOrderedList = lines.length > 0 && lines.every(line => /^\d+\.\s/.test(line))
  if (isOrderedList) {
    return lines.map(line => stripInlineFormatting(line.replace(/^\d+\.\s+/, ''))).join('\n')
  }
  return stripInlineFormatting(block)
}

// Preserve source whitespace exactly: offsets use UTF-16 positions in visible text.
function applyBionicReading(text: string) {
  return text.split(/(\s+)/).map((part, index) => {
    if (!part) return null
    if (/^\s+$/.test(part)) return <span key={index}>{part}</span>
    const mid = Math.min(part.length, Math.max(1, Math.ceil(part.length * 0.45)))
    return (
      <span key={index}>
        <strong className="font-black">{part.slice(0, mid)}</strong>
        {part.slice(mid)}
      </span>
    )
  })
}

function renderPlainSegment(
  text: string,
  isBionic: boolean,
  keyPrefix: string,
  baseOffset: number,
  highlights: EbookHighlight[]
): React.ReactNode {
  if (!text) return null
  const boundaries = new Set<number>([0, text.length])
  for (const highlight of highlights) {
    const start = Math.max(0, highlight.startOffset - baseOffset)
    const end = Math.min(text.length, highlight.endOffset - baseOffset)
    if (end > start) {
      boundaries.add(start)
      boundaries.add(end)
    }
  }
  const sorted = [...boundaries].sort((a, b) => a - b)
  return sorted.slice(0, -1).map((start, index) => {
    const end = sorted[index + 1]
    const segment = text.slice(start, end)
    if (!segment) return null
    const absoluteStart = baseOffset + start
    const absoluteEnd = baseOffset + end
    const active = highlights.find(
      highlight => highlight.startOffset <= absoluteStart && highlight.endOffset >= absoluteEnd
    )
    if (active) {
      return (
        <mark
          key={`${keyPrefix}-${index}`}
          className={`${HIGHLIGHT_CLASSES[active.color] || HIGHLIGHT_CLASSES.yellow} font-semibold rounded px-1 py-0.5 transition-colors`}
        >
          {isBionic ? applyBionicReading(segment) : segment}
        </mark>
      )
    }
    return (
      <span key={`${keyPrefix}-${index}`}>
        {isBionic ? applyBionicReading(segment) : segment}
      </span>
    )
  })
}

function renderFormattedInline(
  text: string,
  isBionic: boolean,
  keyPrefix = 'inl',
  baseOffset = 0,
  highlights: EbookHighlight[] = []
): React.ReactNode {
  if (!text) return null
  const parts = text.split(INLINE_TOKEN_REGEX)
  let cursor = baseOffset

  return parts.map((part, partIndex) => {
    const key = `${keyPrefix}-${partIndex}`
    if (!part) return null

    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      const inner = part.slice(2, -2)
      const node = (
        <strong key={key} className="font-extrabold text-current">
          {renderFormattedInline(inner, isBionic, `${key}-b`, cursor, highlights)}
        </strong>
      )
      cursor += stripInlineFormatting(inner).length
      return node
    }

    if (part.startsWith('*') && part.endsWith('*') && part.length >= 2) {
      const inner = part.slice(1, -1)
      const node = (
        <em key={key} className="italic">
          {renderFormattedInline(inner, isBionic, `${key}-i`, cursor, highlights)}
        </em>
      )
      cursor += stripInlineFormatting(inner).length
      return node
    }

    if (
      part.startsWith(String.fromCharCode(96)) &&
      part.endsWith(String.fromCharCode(96)) &&
      part.length >= 2
    ) {
      const inner = part.slice(1, -1)
      const node = (
        <code
          key={key}
          className="px-1.5 py-0.5 mx-0.5 rounded-md bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 font-mono text-[0.85em] font-semibold border border-indigo-500/20"
        >
          {renderPlainSegment(inner, false, `${key}-code`, cursor, highlights)}
        </code>
      )
      cursor += inner.length
      return node
    }

    if (part.startsWith('$') && part.endsWith('$') && part.length >= 2) {
      const inner = part.slice(1, -1)
      const node = (
        <span
          key={key}
          className="px-1.5 py-0.5 mx-0.5 rounded-md bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-mono text-[0.9em] font-semibold border border-indigo-500/20 inline-block max-w-full align-baseline"
        >
          {renderPlainSegment(inner, false, `${key}-math`, cursor, highlights)}
        </span>
      )
      cursor += inner.length
      return node
    }

    const node = renderPlainSegment(part, isBionic, key, cursor, highlights)
    cursor += part.length
    return node
  })
}

export function EbookViewer({ contentMarkdown, settings, highlights = [], onTextSelected }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)

  const themeClasses = useMemo(() => {
    switch (settings.theme) {
      case 'light':
        return 'bg-white text-gray-900 border-gray-200'
      case 'sepia':
        return 'bg-[#fbf0d9] text-[#433422] border-[#e8d7b8]'
      case 'dark':
        return 'bg-slate-900 text-slate-100 border-slate-800'
      case 'oled':
        return 'bg-black text-white border-neutral-800'
      default:
        return 'bg-white text-gray-900'
    }
  }, [settings.theme])

  const fontClass = useMemo(() => {
    switch (settings.fontFamily) {
      case 'inter':
        return 'font-sans'
      case 'merriweather':
        return 'font-serif'
      case 'jetbrains-mono':
        return 'font-mono'
      case 'opendyslexic':
        return 'font-sans tracking-wide'
      default:
        return 'font-serif'
    }
  }, [settings.fontFamily])

  const handleSelection = () => {
    const selection = window.getSelection()
    if (!selection || selection.isCollapsed || !selection.toString().trim()) {
      onTextSelected(null)
      return
    }

    const selectedText = selection.toString()
    if (selectedText.trim().length < 2) {
      onTextSelected(null)
      return
    }

    try {
      const range = selection.getRangeAt(0)
      const findBlock = (node: Node): HTMLElement | null => {
        const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement
        return element?.closest<HTMLElement>('[data-ebook-block]') ?? null
      }
      const startBlock = findBlock(range.startContainer)
      const endBlock = findBlock(range.endContainer)
      if (
        !startBlock ||
        !endBlock ||
        !containerRef.current?.contains(startBlock) ||
        !containerRef.current.contains(endBlock)
      ) {
        onTextSelected(null)
        return
      }

      const startBlockOffset = Number(startBlock.dataset.ebookBlockOffset)
      const endBlockOffset = Number(endBlock.dataset.ebookBlockOffset)
      if (
        !Number.isInteger(startBlockOffset) ||
        startBlockOffset < 0 ||
        !Number.isInteger(endBlockOffset) ||
        endBlockOffset < 0
      ) {
        onTextSelected(null)
        return
      }

      const startPrefix = document.createRange()
      startPrefix.selectNodeContents(startBlock)
      startPrefix.setEnd(range.startContainer, range.startOffset)

      const endPrefix = document.createRange()
      endPrefix.selectNodeContents(endBlock)
      endPrefix.setEnd(range.endContainer, range.endOffset)

      const leadingWhitespace = selectedText.length - selectedText.trimStart().length
      const trailingWhitespace = selectedText.length - selectedText.trimEnd().length
      const text = selectedText.trim()
      const startOffset = startBlockOffset + startPrefix.toString().length + leadingWhitespace
      const endOffset = endBlockOffset + endPrefix.toString().length - trailingWhitespace
      if (endOffset <= startOffset) {
        onTextSelected(null)
        return
      }

      const rect = range.getBoundingClientRect()
      onTextSelected({
        text,
        x: rect.left + rect.width / 2,
        y: rect.top,
        startOffset,
        endOffset,
      })
    } catch {
      onTextSelected(null)
    }
  }

  const paragraphs = useMemo(() => bookBlocks(contentMarkdown), [contentMarkdown])
  const renderBlocks = useMemo(() => {
    let currentOffset = 0
    return paragraphs.map((paragraph, index) => {
      const displayText = getHighlightableBlockText(paragraph)
      if (displayText === null) {
        return { paragraph, index, baseOffset: null as number | null, displayText: '' }
      }
      const baseOffset = currentOffset
      currentOffset += displayText.length
      return { paragraph, index, baseOffset, displayText }
    })
  }, [paragraphs])
  const fullDisplayText = useMemo(
    () => renderBlocks.map(block => block.displayText).join(''),
    [renderBlocks]
  )
  const anchoredHighlights = useMemo(
    () =>
      highlights.map(highlight => {
        // Legacy records stored only 0..text.length. Recover their first visible occurrence.
        if (highlight.startOffset !== 0 || highlight.endOffset !== highlight.text.length) {
          return highlight
        }
        const found = fullDisplayText.indexOf(highlight.text)
        return found < 0
          ? highlight
          : { ...highlight, startOffset: found, endOffset: found + highlight.text.length }
      }),
    [highlights, fullDisplayText]
  )
  const renderContentWithHighlights = (text: string, baseOffset: number) =>
    renderFormattedInline(
      text,
      !!settings.bionicReading,
      `${'hl-' + baseOffset}`
      baseOffset,
      anchoredHighlights
    )

  return (
    <div
      ref={containerRef}
      onMouseUp={handleSelection}
      onTouchEnd={handleSelection}
      className={`min-h-[80vh] min-w-0 [overflow-wrap:anywhere] px-4 py-5 sm:p-8 md:p-12 rounded-2xl sm:rounded-3xl transition-colors duration-200 shadow-sm border ${themeClasses} ${fontClass}`}
      style={{
        fontSize: `${settings.fontSize}px`,
        lineHeight: settings.lineHeight,
        textAlign: settings.textAlign,
      }}
    >
      <div
        data-book-blocks=""
        className={`mx-auto [&>[data-found]]:outline [&>[data-found]]:outline-2 [&>[data-found]]:outline-offset-4 [&>[data-found]]:outline-indigo-500 [&>[data-found]]:rounded-lg space-y-4 sm:space-y-6 ${settings.contentWidth === 'narrow' ? 'max-w-prose' : settings.contentWidth === 'wide' ? 'max-w-none' : 'max-w-3xl'}`}
      >
        {renderBlocks.map(({ paragraph: p, index: idx, baseOffset }) => {
          const offset = baseOffset ?? 0
          const anchorProps =
            baseOffset === null
              ? {}
              : {
                  'data-ebook-block': '',
                  'data-ebook-block-offset': baseOffset,
                }
          if (p.startsWith('# ')) {
            return (
              <h1
                key={idx}
                {...anchorProps}
                className="text-2xl sm:text-3xl font-extrabold tracking-tight sm:pt-3 pb-2 border-b border-current/10"
              >
                {renderContentWithHighlights(p.replace('# ', ''), offset)}
              </h1>
            )
          }
          if (p.startsWith('## ')) {
            return (
              <h2
                key={idx}
                {...anchorProps}
                className="text-xl sm:text-2xl font-extrabold tracking-tight pt-2 pb-1"
              >
                {renderContentWithHighlights(p.replace('## ', ''), offset)}
              </h2>
            )
          }
          if (p.startsWith('### ')) {
            return (
              <h3 key={idx} {...anchorProps} className="text-xl font-black pt-2">
                {renderContentWithHighlights(p.replace('### ', ''), offset)}
              </h3>
            )
          }
          if (p.startsWith('> ')) {
            const quoteContent = p
              .split('\n')
              .map(line => line.replace(/^>\s?/, ''))
              .join(' ')
            return (
              <blockquote
                key={idx}
                {...anchorProps}
                className="p-5 rounded-2xl bg-current/5 border-l-4 border-indigo-500 italic my-4 space-y-1"
              >
                {renderContentWithHighlights(quoteContent, offset)}
              </blockquote>
            )
          }
          if (p.startsWith('$$') && p.endsWith('$$')) {
            const math = p.slice(2, -2).trim()
            return (
              <div
                key={idx}
                className="my-6 p-5 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-center font-mono text-base md:text-lg text-indigo-600 dark:text-indigo-300 overflow-x-auto shadow-sm"
              >
                <div className="text-[10px] uppercase font-bold tracking-widest text-indigo-400 mb-1">
                  EQUATION
                </div>
                <div className="font-semibold tracking-wide">{math}</div>
              </div>
            )
          }
          if (p === '---') {
            return <hr key={idx} className="my-8 border-current/10" />
          }
          if (p.startsWith(String.fromCharCode(96).repeat(3))) {
            const lines = p.split('\n')
            const lang = lines[0].replace(String.fromCharCode(96).repeat(3), '').trim()
            const code = lines
              .slice(
                1,
                lines[lines.length - 1]?.trim().startsWith(String.fromCharCode(96).repeat(3))
                  ? -1
                  : undefined
              )
              .join('\n')
            return (
              <div
                key={idx}
                className="my-5 rounded-2xl overflow-hidden border border-slate-800 bg-slate-950 shadow-xl"
              >
                {lang && (
                  <div className="flex items-center justify-between px-4 py-2 bg-slate-900 border-b border-slate-800 text-xs font-mono text-slate-400">
                    <span>{lang}</span>
                    <span className="text-[10px] uppercase tracking-wider bg-slate-800 px-2 py-0.5 rounded text-slate-300">
                      Code
                    </span>
                  </div>
                )}
                <pre className="p-5 text-slate-100 font-mono text-sm overflow-x-auto leading-relaxed">
                  <code>{code}</code>
                </pre>
              </div>
            )
          }

          const lines = p
            .split('\n')
            .map(line => line.trim())
            .filter(Boolean)
          const isUnorderedList =
            lines.length > 0 && lines.every(line => line.startsWith('- ') || line.startsWith('* '))
          if (isUnorderedList) {
            let itemOffset = offset
            return (
              <ul key={idx} className="my-4 space-y-2.5 pl-6 list-disc marker:text-indigo-500">
                {lines.map((line, lineIndex) => {
                  const itemText = line.replace(/^[-*]\s+/, '')
                  const currentOffset = itemOffset
                  itemOffset += stripInlineFormatting(itemText).length + 1
                  return (
                    <li
                      key={lineIndex}
                      data-ebook-block=""
                      data-ebook-block-offset={currentOffset}
                      className="leading-[inherit]"
                    >
                      {renderContentWithHighlights(itemText, currentOffset)}
                    </li>
                  )
                })}
              </ul>
            )
          }

          const isOrderedList = lines.length > 0 && lines.every(line => /^\d+\.\s/.test(line))
          if (isOrderedList) {
            let itemOffset = offset
            return (
              <ol
                key={idx}
                start={Number.parseInt(lines[0], 10)}
                className="my-4 space-y-2.5 pl-6 list-decimal marker:font-semibold marker:text-indigo-500"
              >
                {lines.map((line, lineIndex) => {
                  const itemText = line.replace(/^\d+\.\s+/, '')
                  const currentOffset = itemOffset
                  itemOffset += stripInlineFormatting(itemText).length + 1
                  return (
                    <li
                      key={lineIndex}
                      data-ebook-block=""
                      data-ebook-block-offset={currentOffset}
                      className="leading-[inherit]"
                    >
                      {renderContentWithHighlights(itemText, currentOffset)}
                    </li>
                  )
                })}
              </ol>
            )
          }

          return (
            <p key={idx} {...anchorProps} className="leading-[inherit]">
              {renderContentWithHighlights(p, offset)}
            </p>
          )
        })}
      </div>
    </div>
  )
}
