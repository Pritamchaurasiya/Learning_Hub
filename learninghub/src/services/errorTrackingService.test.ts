import { describe, it, expect, vi, beforeEach } from 'vitest'

const monitoring = vi.hoisted(() => ({
  addMonitoringBreadcrumb: vi.fn(),
  captureError: vi.fn(),
  captureMessage: vi.fn(),
  initMonitoring: vi.fn(),
  setMonitoringTag: vi.fn(),
  setMonitoringUser: vi.fn(),
  startMonitoringSpan: vi.fn(() => ({ finish: vi.fn() })),
}))

vi.mock('../utils/monitoring', () => monitoring)

import { errorTrackingService } from './errorTrackingService'

describe('errorTrackingService', () => {
  beforeEach(() => vi.clearAllMocks())

  it('delegates initialisation to the monitoring setup', () => {
    errorTrackingService.initialize()
    expect(monitoring.initMonitoring).toHaveBeenCalledTimes(1)
  })

  it('sends only the user id, never email or username', () => {
    errorTrackingService.setUser({ id: 'u1', email: 'a@b.c', username: 'asha' } as never)
    expect(monitoring.setMonitoringUser).toHaveBeenCalledWith('u1')
    errorTrackingService.setUser(null)
    expect(monitoring.setMonitoringUser).toHaveBeenLastCalledWith(null)
  })

  it('forwards errors with tags and extras only', () => {
    const error = new Error('boom')
    errorTrackingService.captureError(error, {
      tags: { feature: 'tests-a' },
      extra: { attemptId: 'a1' },
    })
    expect(monitoring.captureError).toHaveBeenCalledWith(error, {
      tags: { feature: 'tests-a' },
      extra: { attemptId: 'a1' },
    })
  })

  it('forwards messages, breadcrumbs, tags and spans', () => {
    errorTrackingService.captureMessage('hi', 'warning')
    errorTrackingService.addBreadcrumb('ui', 'click', { id: 1 })
    errorTrackingService.setTag('k', 'v')
    const span = errorTrackingService.startTransaction('n', 'op')

    expect(monitoring.captureMessage).toHaveBeenCalledWith('hi', 'warning')
    expect(monitoring.addMonitoringBreadcrumb).toHaveBeenCalledWith('ui', 'click', { id: 1 })
    expect(monitoring.setMonitoringTag).toHaveBeenCalledWith('k', 'v')
    expect(monitoring.startMonitoringSpan).toHaveBeenCalledWith('n', 'op')
    expect(typeof span.finish).toBe('function')
  })
})
