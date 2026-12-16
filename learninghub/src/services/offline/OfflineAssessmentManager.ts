import { testsAService } from '../testsAService'
import { triggerHaptic } from '../../utils/haptics'
import desktopService from '../desktopService'

export interface CachedOfflineBundle {
  userId?: string
  bundleId: string
  testId: string
  title: string
  description?: string | null
  mode: string
  timeLimitMinutes: number
  passingScore: number
  totalMarks: number
  negativeMarks: number
  questions: Array<{
    id: string
    text: string
    type: string
    difficulty: number
    bloomLevel: string
    points: number
    order: number
    options: Array<{ id: string; text: string; order: number }>
  }>
  downloadedAt?: string
  issuedAt?: string
  expiresAt: string
  signature: string
}

export interface BufferedAnswer {
  questionId: string
  answer: string | string[]
  confidence?: string
  timeSpentSeconds: number
  timestampMs: number
}

export interface QueuedOfflineSubmission {
  userId?: string
  id: string
  testId: string
  bundleId: string
  attemptId: string
  answers: Record<string, string | string[]>
  confidences: Record<string, string>
  timesSpent: Record<string, number>
  clientStartedAt: string
  clientCompletedAt: string
  totalElapsedSeconds: number
  bundleSignature: string
  checksum: string
  status: 'PENDING' | 'SYNCING' | 'SYNCED' | 'FAILED'
  retryCount: number
  errorMessage?: string
}

const DB_NAME = 'learninghub_assessments_db'
const DB_VERSION = 1
const STORE_BUNDLES = 'test_bundles'
const STORE_ANSWERS = 'buffered_answers'
const STORE_SYNC_QUEUE = 'sync_queue'

class OfflineAssessmentManager {
  private dbPromise: Promise<IDBDatabase> | null = null
  private isSyncing = false
  private syncListeners = new Set<() => void>()

  private storageKey(testId: string, userId?: string) {
    return userId ? JSON.stringify([userId, testId]) : testId
  }

  /**
   * Check if IndexedDB is supported in current environment
   */
  public isSupported(): boolean {
    return typeof window !== 'undefined' && 'indexedDB' in window && !!window.indexedDB
  }

  private getDB(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise

    this.dbPromise = new Promise((resolve, reject) => {
      if (!this.isSupported()) {
        reject(new Error('IndexedDB not supported in this environment'))
        return
      }

      const request = window.indexedDB.open(DB_NAME, DB_VERSION)

      request.onupgradeneeded = event => {
        const db = (event.target as IDBOpenDBRequest).result
        if (!db.objectStoreNames.contains(STORE_BUNDLES)) {
          db.createObjectStore(STORE_BUNDLES, { keyPath: 'testId' })
        }
        if (!db.objectStoreNames.contains(STORE_ANSWERS)) {
          db.createObjectStore(STORE_ANSWERS, { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains(STORE_SYNC_QUEUE)) {
          db.createObjectStore(STORE_SYNC_QUEUE, { keyPath: 'id' })
        }
      }

      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })

    return this.dbPromise
  }

  /**
   * Compute a simple client-side cryptographic SHA-256 checksum for answer integrity
   */
  public async computeChecksum(data: string): Promise<string> {
    if (typeof window !== 'undefined' && window.crypto?.subtle) {
      const msgUint8 = new TextEncoder().encode(data)
      const hashBuffer = await window.crypto.subtle.digest('SHA-256', msgUint8)
      const hashArray = Array.from(new Uint8Array(hashBuffer))
      return hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
    }
    // Fallback hash
    let hash = 0
    for (let i = 0; i < data.length; i++) {
      hash = (hash << 5) - hash + data.charCodeAt(i)
      hash |= 0
    }
    return Math.abs(hash).toString(16)
  }

  /**
   * Save a downloaded test bundle for offline taking
   */
  public async saveTestBundle(bundle: CachedOfflineBundle): Promise<void> {
    const key = this.storageKey(bundle.testId, bundle.userId)
    if (!bundle.userId && desktopService.isDesktop()) {
      void desktopService.saveOfflineVault(`bundle_${key}`, bundle)
    }
    if (!this.isSupported()) {
      if (!bundle.userId && desktopService.isDesktop()) return
      throw new Error('Offline storage is unavailable in this browser')
    }
    const db = await this.getDB()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_BUNDLES, 'readwrite')
      tx.objectStore(STORE_BUNDLES).put({ ...bundle, testId: key, originalId: bundle.testId })
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  }

  /**
   * Retrieve a cached test bundle by testId
   */
  public async getTestBundle(testId: string, userId?: string): Promise<CachedOfflineBundle | null> {
    const key = this.storageKey(testId, userId)
    if (userId) {
      const db = await this.getDB()
      return new Promise((resolve, reject) => {
        const req = db.transaction(STORE_BUNDLES, 'readonly').objectStore(STORE_BUNDLES).get(key)
        req.onsuccess = () => {
          const b = req.result
          resolve(
            b && b.userId === userId && Date.parse(b.expiresAt) > Date.now()
              ? { ...b, testId }
              : null
          )
        }
        req.onerror = () => reject(req.error)
      })
    }
    if (!this.isSupported()) {
      if (desktopService.isDesktop()) {
        const desktopBundle = (await desktopService.loadOfflineVault(
          `bundle_${testId}`
        )) as CachedOfflineBundle | null
        if (desktopBundle) return desktopBundle
      }
      return null
    }
    try {
      const db = await this.getDB()
      const bundle = await new Promise<CachedOfflineBundle | null>((resolve, reject) => {
        const tx = db.transaction(STORE_BUNDLES, 'readonly')
        const req = tx.objectStore(STORE_BUNDLES).get(testId)
        req.onsuccess = () => resolve(req.result || null)
        req.onerror = () => reject(req.error)
      })
      if (bundle) return bundle
      if (desktopService.isDesktop()) {
        const desktopBundle = (await desktopService.loadOfflineVault(
          `bundle_${testId}`
        )) as CachedOfflineBundle | null
        if (desktopBundle) {
          void this.saveTestBundle(desktopBundle)
          return desktopBundle
        }
      }
      return null
    } catch {
      if (desktopService.isDesktop()) {
        return (await desktopService.loadOfflineVault(
          `bundle_${testId}`
        )) as CachedOfflineBundle | null
      }
      return null
    }
  }

  /**
   * List all cached offline test bundles
   */
  public async listOfflineBundles(userId?: string): Promise<CachedOfflineBundle[]> {
    if (!this.isSupported()) return []
    try {
      const db = await this.getDB()
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_BUNDLES, 'readonly')
        const req = tx.objectStore(STORE_BUNDLES).getAll()
        req.onsuccess = () => {
          const rows: (CachedOfflineBundle & { originalId?: string })[] = req.result || []
          resolve(
            rows
              .filter(
                row =>
                  row.userId === userId &&
                  (!userId ||
                    (/^bundle-\d{13}$/.test(row.bundleId) &&
                      Date.parse(row.expiresAt) > Date.now()))
              )
              .map(({ originalId, ...row }) => ({ ...row, testId: originalId ?? row.testId }))
          )
        }
        req.onerror = () => reject(req.error)
      })
    } catch {
      return []
    }
  }

  /**
   * Buffer an individual question answer while offline with monotonic timestamp
   */
  public async bufferAnswer(
    testId: string,
    attemptId: string,
    answer: BufferedAnswer
  ): Promise<void> {
    const record = {
      id: `${attemptId}_${answer.questionId}`,
      testId,
      attemptId,
      ...answer,
    }
    if (desktopService.isDesktop()) {
      void desktopService.saveOfflineVault(`draft_${record.id}`, record)
    }
    if (!this.isSupported()) return
    const db = await this.getDB()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_ANSWERS, 'readwrite')
      tx.objectStore(STORE_ANSWERS).put(record)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  }

  /**
   * Queue a completed offline test submission for synchronization
   */
  public async queueOfflineSubmission(
    submission: Omit<QueuedOfflineSubmission, 'id' | 'status' | 'retryCount' | 'checksum'>
  ): Promise<string> {
    const db = await this.getDB()
    const id = `sync_${submission.attemptId}_${Date.now()}`
    const checksum = await this.computeChecksum(
      JSON.stringify(submission.answers) + submission.totalElapsedSeconds
    )

    const queuedItem: QueuedOfflineSubmission = {
      ...submission,
      id,
      checksum,
      status: 'PENDING',
      retryCount: 0,
    }

    await new Promise<void>((resolve, reject) => {
      // Consume a single-use download atomically with writing its durable queue entry.
      const tx = db.transaction([STORE_SYNC_QUEUE, STORE_BUNDLES], 'readwrite')
      if (submission.userId) {
        const store = tx.objectStore(STORE_BUNDLES)
        const key = this.storageKey(submission.testId, submission.userId)
        const req = store.get(key)
        req.onsuccess = () => {
          if (req.result?.signature !== submission.bundleSignature) {
            tx.abort()
            return
          }
          store.delete(key)
          tx.objectStore(STORE_SYNC_QUEUE).put(queuedItem)
        }
        tx.onabort = () =>
          reject(new Error('Download already used or replaced. Check Test History.'))
      } else {
        tx.objectStore(STORE_SYNC_QUEUE).put(queuedItem)
      }
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })

    if (desktopService.isDesktop()) {
      void desktopService.saveOfflineVault(id, queuedItem)
    }
    this.notifyListeners()

    // Trigger sync immediately if online
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      void this.syncPendingQueue(submission.userId)
    }

    return id
  }

  /**
   * Get count of pending offline submissions awaiting synchronization
   */
  public async getPendingSyncCount(userId?: string): Promise<number> {
    try {
      const db = await this.getDB()
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_SYNC_QUEUE, 'readonly')
        const req = tx.objectStore(STORE_SYNC_QUEUE).getAll()
        req.onsuccess = () => {
          const items: QueuedOfflineSubmission[] = req.result || []
          resolve(
            items.filter(
              i => i.userId === userId && (i.status === 'PENDING' || i.status === 'FAILED')
            ).length
          )
        }
        req.onerror = () => reject(req.error)
      })
    } catch {
      return 0
    }
  }

  /**
   * Register a listener for pending sync count changes
   */
  public onPendingCountChange(listener: (count: number) => void, userId?: string): () => void {
    const refresh = () => void this.getPendingSyncCount(userId).then(listener)
    this.syncListeners.add(refresh)
    refresh()
    return () => {
      this.syncListeners.delete(refresh)
    }
  }

  private notifyListeners() {
    this.syncListeners.forEach(refresh => refresh())
  }

  /**
   * Replay all pending offline submissions to the backend
   */
  public async syncPendingQueue(userId?: string): Promise<void> {
    if (this.isSyncing || typeof navigator === 'undefined' || !navigator.onLine) return
    this.isSyncing = true

    try {
      const db = await this.getDB()
      const items: QueuedOfflineSubmission[] = await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_SYNC_QUEUE, 'readonly')
        const req = tx.objectStore(STORE_SYNC_QUEUE).getAll()
        req.onsuccess = () => resolve(req.result || [])
        req.onerror = () => reject(req.error)
      })

      const pending = items.filter(
        i => i.userId === userId && (i.status === 'PENDING' || i.status === 'FAILED')
      )

      for (const item of pending) {
        try {
          await testsAService.submitOfflineSync(item.testId, {
            bundleId: item.bundleId,
            attemptId: item.attemptId,
            answers: item.answers,
            confidences: item.confidences,
            timesSpent: item.timesSpent,
            clientStartedAt: item.clientStartedAt,
            clientCompletedAt: item.clientCompletedAt,
            totalElapsedSeconds: item.totalElapsedSeconds,
            bundleSignature: item.bundleSignature,
            checksum: item.checksum,
          })

          // Delete from queue on success
          await new Promise<void>((resolve, reject) => {
            const tx = db.transaction(STORE_SYNC_QUEUE, 'readwrite')
            tx.objectStore(STORE_SYNC_QUEUE).delete(item.id)
            tx.oncomplete = () => resolve()
            tx.onerror = () => reject(tx.error)
          })

          triggerHaptic('success')
        } catch (err) {
          await new Promise<void>((resolve, reject) => {
            const tx = db.transaction(STORE_SYNC_QUEUE, 'readwrite')
            const isConflict =
              err instanceof Error &&
              (err.message.includes('already submitted') || err.message.includes('Conflict'))

            item.status = 'FAILED'
            item.retryCount += 1
            item.errorMessage = isConflict
              ? 'Conflict: Attempt already recorded on server'
              : err instanceof Error
                ? err.message
                : 'Sync failed'

            tx.objectStore(STORE_SYNC_QUEUE).put(item)
            tx.oncomplete = () => resolve()
            tx.onerror = () => reject(tx.error)

            if (isConflict) {
              triggerHaptic('warning')
            }
          })
        }
      }
    } catch (e) {
      console.warn('[OfflineAssessmentManager] Queue sync loop error', e)
    } finally {
      this.isSyncing = false
      this.notifyListeners()
    }
  }
}

export const offlineAssessmentManager = new OfflineAssessmentManager()
