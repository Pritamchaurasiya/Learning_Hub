type InstallEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

// Capture early, even when the visitor starts on another page. The browser
// controls eligibility. Only a click in the offline panel opens the prompt.
let offer: InstallEvent | undefined
const listeners = new Set<() => void>()
const changed = () => listeners.forEach(listener => listener())
function clearOffer() {
  offer = undefined
  changed()
}
window.addEventListener('beforeinstallprompt', event => {
  if (!('prompt' in event) || !('userChoice' in event)) return
  offer = event as InstallEvent
  changed()
})
window.addEventListener('appinstalled', clearOffer)
export const availableInstall = () => offer
export function watchInstall(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
export async function installApp() {
  if (!offer) return false
  const current = offer
  clearOffer()
  try {
    await current.prompt()
    return (await current.userChoice).outcome === 'accepted'
  } catch {
    return false
  }
}
