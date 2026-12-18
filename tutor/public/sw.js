const cacheName = 'lh-studio-v1'
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName)
      const response = await fetch('/studio/', { cache: 'reload' })
      if (!response.ok) throw new Error('Lesson shell unavailable')
      const html = await response.clone().text()
      const assets = [
        ...new Set(
          [...html.matchAll(/(?:href|src)="(\/studio\/_next\/static\/[^"]+)"/g)].map((m) => m[1]),
        ),
      ]
      await cache.addAll(assets)
      await cache.put('/studio/', response)
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (url.origin !== location.origin || event.request.method !== 'GET') return
  if (url.pathname === '/studio/' && event.request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(cacheName)
        try {
          const r = await fetch(event.request)
          if (!r.ok) throw new Error()
          await cache.put('/studio/', r.clone())
          return r
        } catch {
          return (await cache.match('/studio/')) || Response.error()
        }
      })(),
    )
  } else if (url.pathname.startsWith('/studio/_next/static/')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(cacheName)
        const hit = await cache.match(event.request)
        if (hit) return hit
        const response = await fetch(event.request)
        if (response.ok) await cache.put(event.request, response.clone())
        return response
      })(),
    )
  }
})
