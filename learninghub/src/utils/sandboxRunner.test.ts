import { describe, it, expect } from 'vitest'
import { runSandboxedJs } from './sandboxRunner'

describe('runSandboxedJs', () => {
  it('mounts an opaque-origin sandboxed iframe without allow-same-origin', async () => {
    const promise = runSandboxedJs('console.log(1 + 1)', 150)
    const iframe = document.querySelector('iframe[sandbox]')
    expect(iframe).toBeTruthy()
    expect(iframe?.getAttribute('sandbox')).toBe('allow-scripts')
    expect(iframe?.getAttribute('sandbox')).not.toContain('allow-same-origin')

    const result = await promise
    expect(result.timedOut).toBe(true)
    expect(document.querySelector('iframe[sandbox]')).toBeNull()
  })
})
