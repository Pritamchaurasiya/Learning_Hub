import { exported, localTurn, topics, type Thread } from './study'

const escapeText = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

// The download contains no scripts, remote assets or account data. Session
// text is opt-in and stays literal, including any HTML in retrieved snippets.
export function studyBook(thread?: Thread) {
  const chapters = topics.map((topic, i) => {
    const practice = ([1, 2, 3] as const)
      .map(level => {
        const { quiz } = localTurn(topic.title, 'Quiz', topic, '', level)
        if (!quiz) return ''
        return `<div class="exercise"><small>Practice · Level ${level}</small><h3>${escapeText(quiz.prompt)}</h3>
      <ol type="A">${quiz.choices.map(c => `<li>${escapeText(c)}</li>`).join('')}</ol>
      <details><summary>Show hint</summary>${escapeText(quiz.hint)}</details>
      <details><summary>Check answer</summary><strong>${'ABCD'[quiz.correct]} · ${escapeText(quiz.choices[quiz.correct])}</strong><p>${escapeText(quiz.why)}</p></details></div>`
      })
      .join('')
    return `<article id="lesson-${i}"><small>${escapeText(topic.subject)} · Lesson ${i + 1}</small>
      <h2>${escapeText(topic.title)}</h2><p>${escapeText(topic.concept)}</p>
      <div class="rule">${escapeText(topic.formula)}</div>
      <h3>${escapeText(topic.example)}</h3><ol>${topic.steps.map(s => `<li>${escapeText(s)}</li>`).join('')}</ol>
      <p>${escapeText(topic.takeaway)}</p>${practice}<a href="#top">Back to contents ↑</a></article>`
  })
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
  <meta name="viewport" content="width=device-width,initial-scale=1"><title>LearningHub · Offline tutor</title>
  <style>
  *{box-sizing:border-box}body{font:16px/1.65 system-ui,sans-serif;color:#252540;background:#f4f5fd;max-width:850px;margin:auto;padding:clamp(12px,4vw,32px);overflow-wrap:anywhere}
  article,header{background:white;margin-bottom:22px;padding:clamp(18px,5vw,42px);border-radius:24px;border:1px solid #dddff5}
  h1,h2,h3{line-height:1.22;letter-spacing:-.035em}h1{font-size:clamp(32px,6vw,52px);margin:14px 0}
  h2{font-size:1.7rem}h3{font-size:1.08rem}small{font-weight:700;color:#6453aa}
  nav{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,270px),1fr));gap:10px}
  nav a,.rule{padding:14px 16px;background:#f2efff;border-radius:14px;color:#48369b;font-weight:600;text-decoration:none}
  nav a:hover{background:#e5e2ff}a,summary{color:#4d36ad;font-weight:600;cursor:pointer}
  .rule{background:#ddfaf2;color:#155951}.exercise{border-top:1px solid #dddff5;padding:20px 0}
  ol{padding-left:22px}li{margin:7px 0}summary{padding:9px 0}pre{white-space:pre-wrap;font:inherit}
  @media print{body{background:white}article{break-before:page}article,header{border:none}.exercise{break-inside:avoid}}
  </style></head><body id="top"><header><small>LearningHub · AI Tutor</small><h1>Offline study book</h1>
  <p>${topics.length} lessons with worked examples and three practice levels. Try each problem before opening the hint or answer. This file works without internet.</p>
  <nav>${thread ? '<a href="#session">Your saved session</a>' : ''}${topics.map((t, i) => `<a href="#lesson-${i}">${i + 1}. ${escapeText(t.title)}</a>`).join('')}</nav></header>
  ${thread ? `<article id="session"><h2>Your saved session</h2><pre>${escapeText(exported(thread))}</pre><a href="#top">Back to contents ↑</a></article>` : ''}
  ${chapters.join('')}</body></html>`
}
export function downloadFile(content: string, html: boolean) {
  const url = URL.createObjectURL(
    new Blob([content], { type: `${html ? 'text/html' : 'text/markdown'};charset=utf-8` })
  )
  const a = document.createElement('a')
  a.href = url
  a.download = html ? 'LearningHub-offline.html' : 'learninghub-study.md'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
