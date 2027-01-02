import { ArrowUpRight, BookOpen, Code2, FileText, Globe2, Sparkles } from 'lucide-react'
import { plugins, providers, type Discovery, type Plugin } from '../../../tutor/lib/discovery'
import type { Turn, TutorOptions } from './study'

const details = {
  papers: [FileText, 'Journal abstracts with DOI links'],
  wiki: [BookOpen, 'Background and definitions'],
  github: [Code2, 'Public projects and examples'],
  web: [Globe2, 'Wider web results · Requires a server key'],
} as const

export function ToolSettings({
  options,
  set,
}: {
  options: TutorOptions
  set: (next: TutorOptions) => void
}) {
  function toggle(plugin: Plugin) {
    const tools = options.tools.includes(plugin)
      ? options.tools.filter(t => t !== plugin)
      : [...options.tools, plugin]
    if (tools.length) set({ ...options, tools })
  }
  return (
    <div className="tutor-settings">
      <h3>Answer style</h3>
      <div className="depth-select">
        <button aria-pressed={!options.deep} onClick={() => set({ ...options, deep: false })}>
          Quick
        </button>
        <button aria-pressed={options.deep} onClick={() => set({ ...options, deep: true })}>
          Deep reasoning
        </button>
      </div>
      <p>
        Deep reasoning uses GPT-OSS, more of your daily allowance and may take longer. Local lessons
        work without AI.
      </p>
      <h3>Quick explanation model</h3>
      <div className="depth-select">
        <button
          aria-pressed={(options.quickModel ?? 'gemma') === 'gemma'}
          onClick={() => set({ ...options, quickModel: 'gemma' })}
        >
          Gemma 4
        </button>
        <button
          aria-pressed={(options.quickModel ?? 'gemma') === 'qwen'}
          onClick={() => set({ ...options, quickModel: 'qwen' })}
        >
          Qwen 3.8
        </button>
      </div>
      <p>
        This choice applies only to open-ended Explain answers. Qwen uses a larger share of your
        daily AI allowance. Guided steps, quizzes and research keep their validated model routes.
      </p>
      <h3>Research plugins</h3>
      {plugins.map(id => {
        const [Icon, description] = details[id]
        const checked = options.tools.includes(id)
        return (
          <label key={id}>
            <Icon />
            <span>
              {providers[id]}
              <small>{description}</small>
            </span>
            <input
              type="checkbox"
              aria-label={providers[id]}
              checked={checked}
              disabled={checked && options.tools.length === 1}
              onChange={() => toggle(id)}
            />
          </label>
        )
      })}
      <label>
        <Sparkles />
        <span>
          Plan my search
          <small>
            Use one AI request to choose keywords from my topic and tools from this list. Retry the
            full topic if empty.
          </small>
        </span>
        <input
          type="checkbox"
          aria-label="Plan my search"
          checked={!!options.plan}
          onChange={e => set({ ...options, plan: e.target.checked })}
        />
      </label>
      <h3>After searching</h3>
      <label>
        <Sparkles />
        <span>
          Auto brief<small>Compare up to three sources and flag limits.</small>
        </span>
        <input
          type="checkbox"
          aria-label="Auto brief"
          checked={options.autoBrief}
          onChange={e =>
            set({
              ...options,
              autoBrief: e.target.checked,
              autoQuiz: options.autoQuiz && e.target.checked,
            })
          }
        />
      </label>
      <label>
        <BookOpen />
        <span>
          Practice question
          <small>Generate a quiz after the brief. Uses one extra AI request.</small>
        </span>
        <input
          type="checkbox"
          aria-label="Practice question"
          checked={options.autoQuiz}
          disabled={!options.autoBrief}
          onChange={e => set({ ...options, autoQuiz: e.target.checked })}
        />
      </label>
      <p>
        Only your public research topic goes to the selected sources. For a brief or quiz,
        Cloudflare receives the topic and the top excerpts. Settings last until you leave the tutor.
      </p>
    </div>
  )
}

export function ResearchResults({
  turn,
  disabled,
  onBrief,
}: {
  turn: Turn & { discovery: Discovery }
  disabled: boolean
  onBrief: () => void
}) {
  const { discovery: found, research } = turn
  return (
    <section className="papers discovery" aria-label="Research results">
      {turn.searchNote && <small>{turn.searchNote}</small>}
      {research && (
        <section className="synthesis">
          <h3>Research brief</h3>
          <p>{research.synthesis}</p>
          <p>
            <strong>What’s uncertain</strong> {research.uncertainty}
          </p>
        </section>
      )}
      {!!found.unconfigured.length && (
        <p role="status">
          {found.unconfigured.map(t => providers[t]).join(', ')} needs a server key. Choose another
          source.
        </p>
      )}
      {!!found.unavailable.length && (
        <p role="status">
          Unavailable on this search — {found.unavailable.map(t => providers[t]).join(', ')}.
        </p>
      )}
      {turn.briefError && <p role="status">{turn.briefError} Your sources are still available.</p>}
      {!!found.results.length && (
        <>
          <h3>{research ? 'Evidence and further reading' : 'Ranked sources'}</h3>
          {found.results.map((item, i) => {
            const study = research?.studies.find(s => s.source === i + 1)
            return (
              <div key={item.url}>
                <small>
                  {providers[item.tool]} · {item.detail || new URL(item.url).hostname}
                  {research && !study ? ' · Further reading' : ''}
                </small>
                <a href={item.url} target="_blank" rel="noopener noreferrer">
                  [{i + 1}] {item.title} <ArrowUpRight />
                </a>
                {study && (
                  <>
                    <p>{study.finding}</p>
                    <p>
                      <strong>Limit</strong> {study.limitation}
                    </p>
                  </>
                )}
                <details>
                  <summary>Source excerpt</summary>
                  <p>{item.excerpt}</p>
                </details>
              </div>
            )
          })}
          <small>Based on excerpts. Check the originals before citing or running code.</small>
          {!research && (
            <button disabled={disabled} onClick={onBrief}>
              <Sparkles /> {turn.briefError ? 'Retry brief' : 'Compare sources'}
            </button>
          )}
        </>
      )}
    </section>
  )
}
