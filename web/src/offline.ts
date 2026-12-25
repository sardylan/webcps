// Installs the service worker (offline.worker.js), which opens the site without internet, and tells
// when it has a new version of the site ready.

/** Calls `onReady` when a new version is ready, with the function that moves this page to it. */
export const keepOffline = async (onReady: (update: () => void) => void): Promise<void> => {
  // The dev server has no service worker; browsers offer them only to secure pages.
  const root = document.querySelector<HTMLLinkElement>('link[rel=manifest]')?.href
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || root === undefined) {
    return
  }
  const workers = navigator.serviceWorker
  let registration: ServiceWorkerRegistration
  try {
    registration = await workers.register(new URL('sw.js', root))
  } catch {
    // Refused by the browser or its settings: the site works as without it.
    return
  }

  const update = () => {
    // Already taken over, from another page.
    if (!registration.waiting) {
      window.location.reload()
      return
    }
    // Only this page: another one may have unsaved changes.
    workers.addEventListener('controllerchange', () => window.location.reload(), { once: true })
    registration.waiting.postMessage('activate')
  }
  // The first visit installs the current version: nothing to tell.
  const tell = () => {
    if (registration.waiting && workers.controller) {
      onReady(update)
    }
  }
  tell()
  const follow = (worker: ServiceWorker | null) => worker?.addEventListener('statechange', tell)
  follow(registration.installing)
  registration.addEventListener('updatefound', () => follow(registration.installing))
}
