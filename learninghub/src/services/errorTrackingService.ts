/**
 * Error Tracking Service - thin facade over the Sentry setup in `utils/monitoring`.
 *
 * Kept for callers that prefer a class-style API. All privacy rules (no PII, consent-gated
 * session replay, URL scrubbing) live in `utils/monitoring`, so nothing is duplicated here.
 */

import React from 'react'
import type { User } from '../types/user'
import {
  addMonitoringBreadcrumb,
  captureError,
  captureMessage,
  initMonitoring,
  setMonitoringTag,
  setMonitoringUser,
  startMonitoringSpan,
} from '../utils/monitoring'

interface ErrorContext {
  tags?: Record<string, string>
  extra?: Record<string, unknown>
}

class ErrorTrackingService {
  /** Starts Sentry if it is configured. Safe to call repeatedly. */
  initialize(): void {
    initMonitoring()
  }

  /** Only the opaque user id is sent - never email or username. */
  setUser(user: Pick<User, 'id'> | null): void {
    setMonitoringUser(user?.id ?? null)
  }

  captureError(error: Error, context?: ErrorContext): void {
    captureError(error, { tags: context?.tags, extra: context?.extra })
  }

  captureMessage(message: string, level: 'info' | 'warning' | 'error' = 'info'): void {
    captureMessage(message, level)
  }

  addBreadcrumb(category: string, message: string, data?: Record<string, unknown>): void {
    addMonitoringBreadcrumb(category, message, data)
  }

  setTag(key: string, value: string): void {
    setMonitoringTag(key, value)
  }

  startTransaction(name: string, op: string): { finish: () => void } {
    return startMonitoringSpan(name, op)
  }
}

export const errorTrackingService = new ErrorTrackingService()

// React Error Boundary integration helper
export function withErrorTracking<P extends object>(
  WrappedComponent: React.ComponentType<P>,
  componentName: string
): React.FC<P> {
  return function WithErrorTracking(props: P) {
    errorTrackingService.addBreadcrumb('react', `${componentName} rendered`, {
      props: Object.keys(props),
    })
    return React.createElement(WrappedComponent, props)
  }
}
