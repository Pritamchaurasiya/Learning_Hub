import { getApps, initializeApp } from 'firebase/app'
import {
  GoogleAuthProvider,
  browserPopupRedirectResolver,
  getAuth,
  inMemoryPersistence,
  initializeAuth,
  signInWithPopup,
  signOut,
} from 'firebase/auth'

export interface GoogleConfig {
  projectId: string
  apiKey: string
  appId: string
  authDomain: string
}

export function googlePopup(config: GoogleConfig) {
  const name = `learninghub-${config.projectId}`
  const app = getApps().find(item => item.name === name) ?? initializeApp(config, name)
  let auth
  try {
    auth = initializeAuth(app, {
      persistence: inMemoryPersistence,
      popupRedirectResolver: browserPopupRedirectResolver,
    })
  } catch {
    auth = getAuth(app)
  }
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  // Trigger the popup synchronously in the click handler, including on mobile Safari.
  return async () => {
    try {
      const credential = await signInWithPopup(auth, provider)
      return await credential.user.getIdToken()
    } finally {
      await signOut(auth).catch(() => {})
    }
  }
}
