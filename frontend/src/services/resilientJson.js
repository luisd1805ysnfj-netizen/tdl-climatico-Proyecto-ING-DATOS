const inFlight = new Map()
const memoryCache = new Map()
const lastRequestAt = new Map()
const blockedUntil = new Map()

function hashKey(value) {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 16777619)
  }
  return `observatory-json-v1-${(hash >>> 0).toString(16)}`
}

function readCache(url) {
  const key = hashKey(url)
  const memory = memoryCache.get(key)
  if (memory) return memory
  if (typeof window === 'undefined') return null
  try {
    const stored = JSON.parse(window.localStorage.getItem(key) ?? 'null')
    if (stored?.savedAt && stored.data) {
      memoryCache.set(key, stored)
      return stored
    }
  } catch {
    try {
      window.localStorage.removeItem(key)
    } catch {
      return null
    }
  }
  return null
}

function writeCache(url, data) {
  const key = hashKey(url)
  const entry = { savedAt: Date.now(), data }
  memoryCache.set(key, entry)
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(key, JSON.stringify(entry))
  } catch {
    return
  }
}

function retryDelay(response, attempt) {
  if (response?.status === 429) return 0
  const retryAfter = response?.headers?.get('Retry-After')
  if (retryAfter && Number.isFinite(Number(retryAfter))) {
    return Math.min(Number(retryAfter) * 1000, 5000)
  }
  return 400 * (2 ** attempt)
}

export async function fetchJsonResilient(url, {
  signal,
  label = 'API',
  timeoutMs = 7000,
  retries = 2,
  ttlMs = 10 * 60 * 1000,
  staleMs = 7 * 24 * 60 * 60 * 1000,
  minIntervalMs = 0,
  rateKey = url,
  headers = {},
} = {}) {
  const cached = readCache(url)
  const age = cached ? Date.now() - cached.savedAt : Infinity
  if (age <= ttlMs) return { data: cached.data, status: 'cache', warning: '' }
  if (signal?.aborted) {
    const error = new Error('Consulta cancelada')
    error.name = 'AbortError'
    throw error
  }
  if (inFlight.has(url)) return inFlight.get(url)
  const cooldown = blockedUntil.get(rateKey)
  if (cooldown > Date.now()) {
    if (cached && age <= staleMs) {
      return { data: cached.data, status: 'cache', warning: `${label} en pausa por límite de consultas; se usa caché local.` }
    }
    throw new Error(`${label} limitado temporalmente; reintente después de ${new Date(cooldown).toLocaleTimeString()}.`)
  }

  const request = (async () => {
    let lastError = null
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      if (signal?.aborted) {
        const error = new Error('Consulta cancelada')
        error.name = 'AbortError'
        throw error
      }
      const gap = Math.max(0, (lastRequestAt.get(rateKey) ?? 0) + minIntervalMs - Date.now())
      if (gap) await new Promise((resolve) => setTimeout(resolve, gap))
      const controller = new AbortController()
      let timedOut = false
      const abortForCaller = () => controller.abort()
      signal?.addEventListener('abort', abortForCaller, { once: true })
      const timeout = setTimeout(() => {
        timedOut = true
        controller.abort()
      }, timeoutMs)
      lastRequestAt.set(rateKey, Date.now())
      let response
      try {
        response = await fetch(url, { signal: controller.signal, headers })
        if (response.status === 429) {
          const retryAfter = response.headers.get('Retry-After')
          const retryAt = retryAfter && Number.isFinite(Number(retryAfter))
            ? Date.now() + Number(retryAfter) * 1000
            : retryAfter ? Date.parse(retryAfter) : NaN
          blockedUntil.set(rateKey, Number.isFinite(retryAt) ? retryAt : Date.now() + 60_000)
          throw new Error(`${label} respondió HTTP 429${retryAfter ? `; Retry-After: ${retryAfter}` : ''}`)
        }
        if (!response.ok) throw new Error(`${label} respondió HTTP ${response.status}`)
        const data = await response.json()
        writeCache(url, data)
        return { data, status: 'connected', warning: '' }
      } catch (error) {
        if (signal?.aborted) {
          error.name = 'AbortError'
          throw error
        }
        lastError = timedOut ? new Error(`${label} excedió ${timeoutMs / 1000}s`) : error
        const retryable = timedOut || !response || [500, 502, 503, 504].includes(response.status)
        if (!retryable || attempt === retries) break
        const delay = retryDelay(response, attempt)
        if (delay) await new Promise((resolve) => setTimeout(resolve, delay))
      } finally {
        clearTimeout(timeout)
        signal?.removeEventListener('abort', abortForCaller)
      }
    }
    if (cached && Date.now() - cached.savedAt <= staleMs) {
      return { data: cached.data, status: 'cache', warning: lastError?.message ?? `${label} no disponible` }
    }
    throw lastError ?? new Error(`${label} no disponible`)
  })()

  inFlight.set(url, request)
  try {
    return await request
  } finally {
    if (inFlight.get(url) === request) inFlight.delete(url)
  }
}
