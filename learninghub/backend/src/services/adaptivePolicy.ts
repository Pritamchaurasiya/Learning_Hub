// Some existing tests use the difficulty field to opt in to adaptive delivery.
export const isAdaptive = (t: { mode?: string; difficulty?: string }) =>
  t.mode === 'ADAPTIVE' || t.difficulty === 'ADAPTIVE'

export type AdaptiveState = {
  version: 1
  current: string | null
  confirmed: string[]
  poolSize: number
}

export function readAdaptiveState(value: unknown): AdaptiveState | undefined {
  const state = value as Partial<AdaptiveState> | null
  if (
    state?.version !== 1 ||
    !(state.current === null || typeof state.current === 'string') ||
    !Array.isArray(state.confirmed) ||
    !state.confirmed.every(id => typeof id === 'string') ||
    !Number.isSafeInteger(state.poolSize)
  )
    return
  return state as AdaptiveState
}
