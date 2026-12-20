import { useState } from 'react'
import { Copy, Check } from 'lucide-react'
import katex from 'katex'
import 'katex/dist/katex.min.css'

function Code({ block }: { block: string }) {
  const [status, set] = useState('')
  const code = block.replace(/^[\w+-]*\r?\n/, '')
  return (
    <div className="code">
      <button
        onClick={() =>
          void navigator.clipboard
            .writeText(code)
            .then(() => set('Copied'))
            .catch(() => set('Select text to copy'))
        }
      >
        {status === 'Copied' ? <Check /> : <Copy />}
        {status || 'Copy'}
      </button>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  )
}
function lineContent(line: string) {
  return line.split(/(\*\*[^*]+\*\*|`[^`]+`|\$[^$\n]+\$|\\\(.+?\\\))/g).map((s, k) => {
    if (k % 2 === 0) return s
    if (s.startsWith('**')) return <strong key={k}>{s.slice(2, -2)}</strong>
    if (s.startsWith('`')) return <code key={k}>{s.slice(1, -1)}</code>
    const math = s.startsWith('$') ? s.slice(1, -1) : s.slice(2, -2)
    return (
      <span
        key={k}
        ref={node => {
          if (!node) return
          try {
            katex.render(math, node, {
              trust: false,
              throwOnError: false,
              maxExpand: 200,
              maxSize: 8,
            })
          } catch {
            node.textContent = math
          }
        }}
      />
    )
  })
}
export default function Reply({ text, inline }: { text: string; inline?: boolean }) {
  if (inline) return <>{lineContent(text)}</>
  return (
    <div className="rich">
      {text.split('```').map((part, i) =>
        i % 2 ? (
          <Code block={part} key={i} />
        ) : (
          <div key={i}>
            {part
              .replace(
                /\\\[([\s\S]*?)\\\]|\$\$([\s\S]*?)\$\$/g,
                (_, l: string, r: string) => `$${(l || r || '').replace(/\n/g, ' ')}$`
              )
              .split('\n')
              .map((line, j) =>
                line.startsWith('#') ? (
                  <h3 key={j}>{lineContent(line.replace(/^#+\s*/, ''))}</h3>
                ) : (
                  <p key={j}>{lineContent(line.replace(/^[-*]\s/, '• '))}</p>
                )
              )}
          </div>
        )
      )}
    </div>
  )
}
