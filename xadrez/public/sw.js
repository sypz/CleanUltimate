const CACHE = 'xadrez-__V__'
const FILES = ['/', '/app.js', '/worker.js', '/style.css', '/font.woff2', '/icon-180.png', '/icon-192.png', '/icon-512.png', '/manifest.webmanifest']
addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => skipWaiting()))
})
addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('xadrez-') && k !== CACHE).map(k => caches.delete(k)))).then(() => clients.claim()))
})
// Rede primeiro (sempre a versão nova), cache quando estiver sem internet.
addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  const cached = () => caches.match(e.request.mode === 'navigate' ? '/' : e.request, { ignoreSearch: true })
  e.respondWith(
    fetch(e.request, { signal: AbortSignal.timeout(4000) }).then(r => (r.ok ? r : cached().then(c => c || r)), () => cached().then(c => c || Response.error())),
  )
})
