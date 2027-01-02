import CodeMirror from '@uiw/react-codemirror'
import { EditorView } from '@codemirror/view'
import { javascript } from '@codemirror/lang-javascript'
import { python } from '@codemirror/lang-python'
import { cpp } from '@codemirror/lang-cpp'
import { oneDark } from '@codemirror/theme-one-dark'
import { useMemo } from 'react'

export interface CodeEditorPanelProps {
  value: string
  language: string
  fontSize?: number
  height?: string
  onChange: (value: string) => void
  onMount?: (view: EditorView) => void
}

/**
 * Lazy-loaded CodeMirror bundle boundary so grammar & theme chunks
 * never leak into non-editor routes.
 */
export function CodeEditorPanel({
  value,
  language,
  fontSize = 14,
  height = '100%',
  onChange,
  onMount,
}: CodeEditorPanelProps) {
  const extensions = useMemo(() => {
    const langExt =
      language === 'python'
        ? python()
        : language === 'cpp' || language === 'c'
          ? cpp()
          : language === 'typescript'
            ? javascript({ typescript: true })
            : javascript({ jsx: true })

    return [
      langExt,
      EditorView.lineWrapping,
      EditorView.theme({
        '&': { fontSize: `${fontSize}px`, height: '100%' },
        '.cm-scroller': { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, monospace' },
      }),
    ]
  }, [language, fontSize])

  return (
    <CodeMirror
      value={value}
      height={height}
      theme={oneDark}
      extensions={extensions}
      onChange={onChange}
      onCreateEditor={onMount}
      basicSetup={{
        lineNumbers: true,
        highlightActiveLineGutter: true,
        foldGutter: true,
        autocompletion: true,
        bracketMatching: true,
        closeBrackets: true,
      }}
    />
  )
}

export default CodeEditorPanel
