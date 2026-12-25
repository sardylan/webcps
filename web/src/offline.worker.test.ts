import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const SCOPE = 'https://example.test/app/'
const at = (address: string): string => new URL(address, SCOPE).href.replace(/\?.*/, '')

/** Runs the worker with a made-up browser around it. */
const startWorker = (stored: Map<string, Map<string, string>>, network: (address: string) => string | undefined) => {
  const listeners: Record<string, (event: object) => void> = {}
  const get = (request: { url: string }) => {
    const found = network(at(request.url))
    return found === undefined ? Promise.reject(new Error('offline')) : Promise.resolve(found)
  }
  const caches = {
    open: (name: string) => {
      const files = stored.get(name) ?? new Map<string, string>()
      stored.set(name, files)
      return Promise.resolve({
        addAll: async (requests: { url: string }[]) => {
          const found = await Promise.all(requests.map(get))
          requests.forEach((request, i) => files.set(at(request.url), found[i] ?? ''))
        },
        match: (request: { url: string }) => Promise.resolve(files.get(at(request.url))),
      })
    },
    keys: () => Promise.resolve([...stored.keys()]),
    delete: (name: string) => Promise.resolve(stored.delete(name)),
  }
  class FakeRequest {
    url: string
    constructor(address: string) {
      this.url = at(address)
    }
  }
  const self = { registration: { scope: SCOPE }, addEventListener: (type: string, f: (event: object) => void) => (listeners[type] = f) }
  const build = { version: '2', files: ['./', 'yaesu/ft70d', 'assets/a.js'] }
  new Function('self', 'caches', 'fetch', 'Request', '__BUILD__', readFileSync('src/offline.worker.js', 'utf8'))(self, caches, get, FakeRequest, build)
  return {
    run: async (type: string) => {
      let work: Promise<unknown> = Promise.resolve()
      listeners[type]?.({ waitUntil: (p: Promise<unknown>) => (work = p) })
      await work
    },
    ask: (url: string, method = 'GET') => {
      let answer: Promise<string> | undefined
      listeners.fetch?.({ request: { url, method }, respondWith: (p: Promise<string>) => (answer = p) })
      return answer
    },
  }
}

describe('the service worker', () => {
  it('opens every page without internet once installed', async () => {
    let online = true
    const worker = startWorker(new Map(), (address) => (online ? `file ${address}` : undefined))
    await worker.run('install')
    online = false
    expect(await worker.ask(SCOPE)).toBe(`file ${SCOPE}`)
    expect(await worker.ask(`${SCOPE}yaesu/ft70d?x=1`)).toBe(`file ${SCOPE}yaesu/ft70d`)
    await expect(worker.ask(`${SCOPE}other`)).rejects.toThrow('offline')
  })

  it('leaves alone other sites and what is not a plain read', () => {
    const worker = startWorker(new Map(), () => 'x')
    expect(worker.ask('https://elsewhere.test/')).toBeUndefined()
    expect(worker.ask(SCOPE, 'POST')).toBeUndefined()
  })

  it('is not installed when a file is missing', async () => {
    const stored = new Map<string, Map<string, string>>()
    const worker = startWorker(stored, (address) => (address.endsWith('a.js') ? undefined : 'x'))
    await expect(worker.run('install')).rejects.toThrow()
    expect(stored.get('webcps-2')?.size).toBe(0)
  })

  it("removes the old versions, not other sites' files on the same address", async () => {
    const stored = new Map([['webcps-1', new Map<string, string>()], ['another', new Map<string, string>()]])
    const worker = startWorker(stored, () => 'x')
    await worker.run('install')
    expect([...stored.keys()]).toContain('webcps-1')
    await worker.run('activate')
    expect([...stored.keys()]).toEqual(['another', 'webcps-2'])
  })
})
