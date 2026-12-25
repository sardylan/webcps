// The service worker: keeps the site's own files in the browser, so that it opens without internet.
// The build writes it as dist/sw.js, with the list of files (vite.config.ts). What the user opens never
// passes here.

const { version, files } = __BUILD__
const PREFIX = 'webcps-'
const CACHE = PREFIX + version

// All the files of a version or none: when one fails, the browser tries again at a later visit.
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(files.map((file) => new Request(file, { cache: 'reload' })))))
})

// A new version waits until every page of the old one is closed, or until the user asks (ui/UpdateNotice.tsx).
self.addEventListener('message', (event) => {
  if (event.data === 'activate') {
    self.skipWaiting()
  }
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) => Promise.all(names.filter((name) => name.startsWith(PREFIX) && name !== CACHE).map((name) => caches.delete(name)))),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) {
    return
  }
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) => cache.match(request, { ignoreSearch: true, ignoreVary: true }))
      .then((saved) => saved ?? fetch(request)),
  )
})
