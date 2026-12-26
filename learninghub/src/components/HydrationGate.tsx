import { useEffect, useState } from 'react'
import { useStore } from '../stores/useStore'
import { LoadingScreen } from './ui/LoadingScreen'

/**
 * HydrationGate - Prevents hydration flash by waiting for Zustand store to rehydrate.
 * 
 * Zustand v4 provides `useStore.persist.onFinishHydration`, `hasHydrated()`, and `rehydrate()`.
 * Note: `onRehydrateStorage` is a config-time option inside `persist(...)`, not a method on `useStore.persist`.
 */
export function HydrationGate({ children }: { children: React.ReactNode }) {
  const isHydrated = useStore(state => state.auth.isHydrated)
  const setHydrated = useStore(state => state.setHydrated)
  const [showLoading, setShowLoading] = useState(true)

  useEffect(() => {
    // 1. Fast path: check if already hydrated in Zustand state or persist middleware
    const alreadyHydrated = isHydrated || Boolean(useStore.persist?.hasHydrated?.())
    if (alreadyHydrated) {
      if (!isHydrated) {
        void setHydrated()
      }
      setShowLoading(false)
      return
    }

    let isMounted = true

    // Fallback timer: never block the user indefinitely if storage is empty or fails
    const safetyTimeout = setTimeout(() => {
      if (isMounted) {
        void setHydrated()
        setShowLoading(false)
      }
    }, 1500)

    // 2. Listen for hydration completion
    const unsubscribe = useStore.persist?.onFinishHydration?.(() => {
      if (isMounted) {
        void setHydrated()
        setShowLoading(false)
      }
    })

    // 3. Kick off rehydration (configured with skipHydration: true in useStore.ts)
    if (useStore.persist?.rehydrate) {
      try {
        const rehydrateResult = useStore.persist.rehydrate()
        if (rehydrateResult && typeof (rehydrateResult as Promise<void>).then === 'function') {
          ;(rehydrateResult as Promise<void>)
            .then(() => {
              if (isMounted) {
                void setHydrated()
                setShowLoading(false)
              }
            })
            .catch((err: unknown) => {
              console.error('[Hydration] Rehydration error:', err)
              if (isMounted) {
                void setHydrated()
                setShowLoading(false)
              }
            })
        } else {
          if (isMounted) {
            void setHydrated()
            setShowLoading(false)
          }
        }
      } catch (err: unknown) {
        console.error('[Hydration] Synchronous rehydration error:', err)
        if (isMounted) {
          void setHydrated()
          setShowLoading(false)
        }
      }
    } else {
      void setHydrated()
      setShowLoading(false)
    }

    return () => {
      isMounted = false
      clearTimeout(safetyTimeout)
      unsubscribe?.()
    }
  }, [isHydrated, setHydrated])

  if (showLoading) {
    return <LoadingScreen fullScreen={true} />
  }

  return <>{children}</>
}