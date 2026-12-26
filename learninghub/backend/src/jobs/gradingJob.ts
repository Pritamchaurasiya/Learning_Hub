import { claimGradeTasks, GRADE_BATCH_SIZE } from '../services/gradeTasks'
import { runGradeTask } from '../services/subjectiveGrading'
import logger from '../utils/logger'
import { gradeTaskOutcomes } from '../utils/metrics'

// A single non-overlapping batch per process. Other instances skip locked work.
export async function runGradingBatch() {
  const leases = await claimGradeTasks()
  const results = await Promise.allSettled(leases.map(runGradeTask))
  for (const result of results) {
    const outcome = result.status === 'fulfilled' ? result.value : 'error'
    gradeTaskOutcomes.inc({ outcome })
    if (outcome === 'error')
      logger.warn('[Grading] Task interrupted, lease recovery remains active')
  }
  return leases.length
}

let enabled = false
let running = false
let requested = false
let timer: ReturnType<typeof setTimeout> | undefined

function schedule(delay: number) {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => void drain(), delay)
  timer.unref?.()
}

async function drain() {
  if (!enabled || running) return
  running = true
  requested = false
  let delay = 60_000
  try {
    const count = await runGradingBatch()
    if (count === GRADE_BATCH_SIZE) delay = 0
    else if (count) delay = 15_000
  } catch {
    logger.warn('[Grading] Could not claim work, retrying after backoff')
    delay = 15_000
  } finally {
    running = false
    if (enabled) schedule(requested ? 0 : delay)
  }
}

export function wakeGradingJob() {
  if (!enabled) return
  if (running) requested = true
  else schedule(0)
}

export function startGradingJob() {
  if (enabled) return
  enabled = true
  wakeGradingJob()
}

export function stopGradingJob() {
  enabled = false
  requested = false
  if (timer) clearTimeout(timer)
  timer = undefined
}
