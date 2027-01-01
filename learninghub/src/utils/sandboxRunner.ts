/**
 * Executes untrusted JavaScript inside an opaque-origin sandboxed iframe
 * (`sandbox="allow-scripts"`, intentionally omitting `allow-same-origin`) with a
 * strict Content-Security-Policy (`default-src 'none'; connect-src 'none'; img-src 'none'`).
 *
 * Security & preemption caveat: The opaque origin and CSP block access to parent
 * cookies, `localStorage`, `IndexedDB`, app DOM, and outbound network requests.
 * However, in browsers that do not process-isolate `srcdoc` iframes from the
 * parent tab, a synchronous infinite loop (e.g. `while (true) {}`) can starve the
 * main-thread event loop and delay the `setTimeout` callback; true preemption
 * requires a dedicated Web Worker (`worker.terminate()`) or a cross-origin
 * isolated frame.
 */
export interface SandboxResult {
  logs: string[]
  error: string | null
  timedOut: boolean
}

/**
 * Result returned by {@link runSandboxedJsWithResult}, which serializes the
 * snippet's return value separately from console logs (via JSON round-trip).
 * - `undefined` return values set `hasResult: false` and `result: undefined`.
 * - Non-finite numbers (`NaN`, `Infinity`, `-Infinity`) are serialized as strings.
 * - Circular objects, `BigInt`, and other non-JSON values fall back to `String(val)`.
 * - Serialized values exceeding 256 KiB fail with an explicit error instead of
 *   being silently truncated.
 */
export interface SandboxWithResult extends SandboxResult {
  result?: unknown
  hasResult?: boolean
}

const MAX_LOGS = 200
const MAX_LOG_LENGTH = 4096
const MAX_ERROR_LENGTH = 2048
const MAX_RESULT_JSON_LENGTH = 256 * 1024
const TRUNCATION_SUFFIX = '… [truncated]'

function createNonce(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Serializes a value as JSON safe for embedding inside an inline `<script>` tag.
 * Escapes `<`, `>`, `&`, U+2028, and U+2029 to prevent `</script>` breakout
 * (case-insensitive) and JavaScript line-separator syntax issues.
 */
export function escapeJsonForInlineScript(value: unknown): string {
  const serialized = JSON.stringify(value)
  const raw = serialized === undefined ? 'null' : serialized
  return raw.replace(/[<>&\u2028\u2029]/g, ch => {
    switch (ch) {
      case '<':
        return '\\u003c'
      case '>':
        return '\\u003e'
      case '&':
        return '\\u0026'
      case '\u2028':
        return '\\u2028'
      case '\u2029':
        return '\\u2029'
      default:
        return ch
    }
  })
}

function truncateText(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value
  if (maxLength <= TRUNCATION_SUFFIX.length) return value.slice(0, maxLength)
  return value.slice(0, maxLength - TRUNCATION_SUFFIX.length) + TRUNCATION_SUFFIX
}

interface SandboxMessagePayload {
  nonce?: string
  logs?: unknown
  error?: unknown
  hasResult?: unknown
  resultJson?: unknown
}

function executeInSandboxedIframe(
  code: string,
  timeoutMs: number,
  captureResult: boolean
): Promise<SandboxWithResult> {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return Promise.resolve(
      captureResult
        ? {
            logs: [],
            error: 'Code sandbox is only available in a browser environment.',
            timedOut: false,
            hasResult: false,
          }
        : {
            logs: [],
            error: 'Code sandbox is only available in a browser environment.',
            timedOut: false,
          }
    )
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
    let timer: number | undefined

    const finish = (result: SandboxWithResult) => {
      if (settled) return
      settled = true
      if (timer !== undefined) {
        window.clearTimeout(timer)
      }
      window.removeEventListener('message', onMessage)
      try {
        iframe.remove()
      } catch {
        // Ignore DOM teardown errors if the iframe was already detached.
      }
      resolve(result)
    }

    const safeToString = (entry: unknown): string => {
      try {
        return String(entry)
      } catch {
        return '[Unstringifiable]'
      }
    }

    const onMessage = (event: MessageEvent) => {
      if (!iframe.contentWindow || event.source !== iframe.contentWindow) return
      const payload = event.data as SandboxMessagePayload | null
      if (
        !payload ||
        typeof payload !== 'object' ||
        Array.isArray(payload) ||
        payload.nonce !== nonce
      ) {
        return
      }

      const logs = Array.isArray(payload.logs)
        ? payload.logs
            .slice(0, MAX_LOGS)
            .map(entry => truncateText(safeToString(entry), MAX_LOG_LENGTH))
        : []
      let error =
        typeof payload.error === 'string' ? truncateText(payload.error, MAX_ERROR_LENGTH) : null

      if (!captureResult) {
        finish({
          logs,
          error,
          timedOut: false,
        })
        return
      }

      let hasResult = false
      let parsedResult: unknown = undefined
      if (payload.hasResult === true) {
        if (typeof payload.resultJson === 'string') {
          if (payload.resultJson.length > MAX_RESULT_JSON_LENGTH) {
            error =
              error ??
              truncateText(
                `Return value exceeded maximum serialized size (${MAX_RESULT_JSON_LENGTH} bytes).`,
                MAX_ERROR_LENGTH
              )
          } else {
            try {
              parsedResult = JSON.parse(payload.resultJson)
              hasResult = true
            } catch {
              error = error ?? 'Failed to parse sandbox return value.'
            }
          }
        } else {
          error = error ?? 'Invalid sandbox return value payload.'
        }
      }

      finish({
        logs,
        error,
        timedOut: false,
        hasResult,
        result: parsedResult,
      })
    }

    try {
      window.addEventListener('message', onMessage)

      timer = window.setTimeout(() => {
        finish(
          captureResult
            ? {
                logs: [],
                error: truncateText(`Execution timed out after ${timeoutMs}ms.`, MAX_ERROR_LENGTH),
                timedOut: true,
                hasResult: false,
              }
            : {
                logs: [],
                error: truncateText(`Execution timed out after ${timeoutMs}ms.`, MAX_ERROR_LENGTH),
                timedOut: true,
              }
        )
      }, timeoutMs)

      const encodedCode = escapeJsonForInlineScript(code)
      const encodedNonce = escapeJsonForInlineScript(nonce)
      const encodedSuffix = escapeJsonForInlineScript(TRUNCATION_SUFFIX)
      const postResultFields = captureResult ? ', hasResult: hasResult, resultJson: resultJson' : ''

      iframe.srcdoc = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'none'; img-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'"></head><body><script>
(function () {
  var logs = [];
  var nonce = ${encodedNonce};
  var maxLogs = ${MAX_LOGS};
  var maxLogLength = ${MAX_LOG_LENGTH};
  var maxErrorLength = ${MAX_ERROR_LENGTH};
  var maxResultJsonLength = ${MAX_RESULT_JSON_LENGTH};
  var truncationSuffix = ${encodedSuffix};
  var captureResult = ${captureResult ? 'true' : 'false'};
  function truncateText(value, maxLength) {
    var text = String(value);
    if (text.length <= maxLength) return text;
    if (maxLength <= truncationSuffix.length) return text.slice(0, maxLength);
    return text.slice(0, maxLength - truncationSuffix.length) + truncationSuffix;
  }
  function format(arg) {
    if (typeof arg === 'string') return arg;
    try {
      var serialized = JSON.stringify(arg);
      return serialized === undefined ? String(arg) : serialized;
    } catch (e) {
      return String(arg);
    }
  }
  function pushLog(prefix, args) {
    if (logs.length >= maxLogs) return;
    var formatted = prefix + Array.prototype.map.call(args, format).join(' ');
    logs.push(truncateText(formatted, maxLogLength));
  }
  var safeConsole = {
    log: function () { pushLog('', arguments); },
    info: function () { pushLog('', arguments); },
    warn: function () { pushLog('WARN: ', arguments); },
    error: function () { pushLog('ERROR: ', arguments); }
  };
  var err = null;
  var hasResult = false;
  var resultJson = null;
  try {
    var fn = new Function('console', ${encodedCode});
    var res = fn(safeConsole);
    if (captureResult && res !== undefined) {
      if (typeof res === 'number' && !isFinite(res)) {
        resultJson = JSON.stringify(String(res));
        hasResult = true;
      } else {
        try {
          var serializedResult = JSON.stringify(res);
          if (serializedResult === undefined) {
            var fallbackUndefinedJson = JSON.stringify(truncateText(String(res), maxResultJsonLength));
            if (fallbackUndefinedJson.length > maxResultJsonLength) {
              err = truncateText('Return value exceeded maximum serialized size (' + maxResultJsonLength + ' bytes).', maxErrorLength);
            } else {
              resultJson = fallbackUndefinedJson;
              hasResult = true;
            }
          } else if (serializedResult.length > maxResultJsonLength) {
            err = truncateText('Return value exceeded maximum serialized size (' + maxResultJsonLength + ' bytes).', maxErrorLength);
          } else {
            resultJson = serializedResult;
            hasResult = true;
          }
        } catch (serializeErr) {
          try {
            var fallbackJson = JSON.stringify(truncateText(String(res), maxResultJsonLength));
            if (fallbackJson.length > maxResultJsonLength) {
              err = truncateText('Return value exceeded maximum serialized size (' + maxResultJsonLength + ' bytes).', maxErrorLength);
            } else {
              resultJson = fallbackJson;
              hasResult = true;
            }
          } catch (strErr) {
            err = truncateText(
              serializeErr && serializeErr.message
                ? 'Result serialization error: ' + String(serializeErr.message)
                : 'Result could not be serialized.',
              maxErrorLength
            );
          }
        }
      }
    }
  } catch (e) {
    err = truncateText(e && e.message ? String(e.message) : String(e), maxErrorLength);
  }
  parent.postMessage({ nonce: nonce, logs: logs, error: err${postResultFields} }, '*');
})();
<\/script></body></html>`

      document.body.appendChild(iframe)
    } catch (unexpectedError) {
      const msg =
        unexpectedError instanceof Error ? unexpectedError.message : String(unexpectedError)
      finish(
        captureResult
          ? {
              logs: [],
              error: truncateText(msg, MAX_ERROR_LENGTH),
              timedOut: false,
              hasResult: false,
            }
          : {
              logs: [],
              error: truncateText(msg, MAX_ERROR_LENGTH),
              timedOut: false,
            }
      )
    }
  })
}

export function runSandboxedJs(code: string, timeoutMs = 2000): Promise<SandboxResult> {
  return executeInSandboxedIframe(code, timeoutMs, false)
}

export function runSandboxedJsWithResult(
  code: string,
  timeoutMs = 2000
): Promise<SandboxWithResult> {
  return executeInSandboxedIframe(code, timeoutMs, true)
}
