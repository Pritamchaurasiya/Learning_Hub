import { expect, it, vi } from 'vitest'
import { availableInstall, installApp, watchInstall } from './appInstall'

it('uses an install offer only after a user action and never reuses the prompt', async () => {
  const listener = vi.fn()
  const stop = watchInstall(listener)
  const prompt = vi.fn().mockResolvedValue(undefined)
  window.dispatchEvent(
    Object.assign(new Event('beforeinstallprompt'), {
      prompt,
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    })
  )
  expect(availableInstall()).toBeDefined()
  expect(prompt).not.toHaveBeenCalled()
  expect(await installApp()).toBe(true)
  expect(await installApp()).toBe(false)
  expect(prompt).toHaveBeenCalledTimes(1)
  expect(listener).toHaveBeenCalledTimes(2)
  stop()
  window.dispatchEvent(new Event('appinstalled'))
  expect(listener).toHaveBeenCalledTimes(2)
})
