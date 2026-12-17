// The module entry runs after blocking stylesheets. A stale edge or a failed
// request can leave a working JS app with no CSS, even with a 200 response.
function styled() {
  return (
    getComputedStyle(document.documentElement).getPropertyValue('--learninghub-styles').trim() ===
    'ready'
  )
}

export async function ensureStyles() {
  if (styled()) return
  try {
    // Vite compiles the same source into a lazy JS chunk with its own hash.
    // Do not reload the page, clear storage or disturb a form in progress.
    const { default: css } = await import('../index.css?inline')
    if (styled()) return
    const style = document.createElement('style')
    style.dataset.recovered = 'true'
    style.textContent = css
    document.head.append(style)
    if (styled()) return
  } catch {
    // Both requests failed. Keep navigation and accessible form controls usable.
  }
  const notice = document.createElement('p')
  notice.setAttribute('role', 'status')
  notice.textContent = 'Page styles could not load. Check your connection and refresh when ready.'
  document.body.prepend(notice)
}
