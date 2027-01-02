/**
 * Executes untrusted scratchpad JavaScript inside an opaque-origin sandboxed
 * iframe (`sandbox="allow-scripts"`, intentionally omitting `allow-same-origin`).
 * The snippet has zero access to cookies, localStorage, IndexedDB, or app DOM,
 * and is forcefully terminated if it exceeds `timeoutMs`.
 */
export interface SandboxResult {
  logs: string[]
  error: string | null
  timedOut: boolean
}

function createNonce(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

export function runSandboxedJs(code: string, timeoutMs = 2000): Promise<SandboxResult> {
  if (typeof document === 'undefined') {
    return Promise.resolve({
      logs: [],
      error: 'Code sandbox is only available in a browser environment.',
      timedOut: false,
    })
  }

  return new Promise(resolve => {
    const nonce = createNonce()
    const iframe = document.createElement('iframe')
    iframe.setAttribute('sandbox', 'allow-scripts')
    iframe.setAttribute('aria-hidden', 'true')
    iframe.setAttribute('tabindex', '-1')
    iframe.style.position = 'fixed'
    iframe.style.width = '0'
    iframe.style.height = '0'
    iframe.style.border = '0'
    iframe.style.pointerEvents = 'none'

    let settled = false
    const finish = (result: SandboxResult) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      window.removeEventListener('message', onMessage)
      iframe.remove()
      resolve(result)
    }

    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframe.contentWindow) return
      const payload = event.data as {
        nonce?: string
        logs?: string[]
        error?: string | null
      } | null
      if (!payload || payload.nonce !== nonce) return
      finish({
        logs: Array.isArray(payload.logs) ? payload.logs.map(String).slice(0, 200) : [],
        error: typeof payload.error === 'string' ? payload.error : null,
        timedOut: false,
      })
    }

    window.addEventListener('message', onMessage)

    const timer = window.setTimeout(() => {
      finish({
        logs: [],
        error: `Execution timed out after ${timeoutMs}ms.`,
        timedOut: true,
      })
    }, timeoutMs)

    const encodedCode = JSON.stringify(code)
    const encodedNonce = JSON.stringify(nonce)
    iframe.srcdoc = `<!doctype html><html><body><script>
(function () {
  var logs = [];
  var nonce = ${encodedNonce};
  function format(arg) {
    if (typeof arg === 'string') return arg;
    try { return JSON.stringify(arg); } catch (e) { return String(arg); }
  }
  var safeConsole = {
    log: function () { logs.push(Array.prototype.map.call(arguments, format).join(' ')); },
    info: function () { logs.push(Array.prototype.map.call(arguments, format).join(' ')); },
    warn: function () { logs.push('WARN: ' + Array.prototype.map.call(arguments, format).join(' ')); },
    error: function () { logs.push('ERROR: ' + Array.prototype.map.call(arguments, format).join(' ')); }
  };
  var err = null;
  try {
    var fn = new Function('console', ${encodedCode});
    fn(safeConsole);
  } catch (e) {
    err = e && e.message ? String(e.message) : String(e);
  }
  parent.postMessage({ nonce: nonce, logs: logs, error: err }, '*');
})();
<\/script></body></html>`

    document.body.appendChild(iframe)
  })
}
