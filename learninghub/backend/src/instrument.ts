/**
 * Process bootstrap. This MUST be the very first import of every entrypoint
 * (server.ts, worker.ts).
 *
 * @sentry/node instruments `http`, `express`, `pg` etc. by patching modules at
 * require time. If any of those modules is loaded before Sentry.init() runs,
 * request tracing and per-request context are silently missing. dotenv is
 * loaded here too so SENTRY_DSN is already in process.env when init runs.
 */
import 'dotenv/config'
import { initSentry } from './utils/sentry'

initSentry()
