import { useCallback, useEffect, useRef, useState } from 'react'
import { getMappedMarkets } from '../services/mappedMarkets'

const CACHE_PREFIX = 'mapped-markets-v1:'
const CACHE_MAX_AGE = 7 * 24 * 60 * 60 * 1000
const EMPTY_LOCATIONS = Object.freeze([])

function readCache(key) {
  try {
    const cached = JSON.parse(localStorage.getItem(`${CACHE_PREFIX}${key}`) || 'null')
    return cached?.savedAt && Date.now() - cached.savedAt <= CACHE_MAX_AGE
      ? cached.result
      : null
  } catch {
    return null
  }
}

function writeCache(key, result) {
  try {
    localStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify({
      savedAt: Date.now(),
      result,
    }))
  } catch {
    return
  }
}

export function useMappedMarkets(location) {
  const [result, setResult] = useState({
    key: '', locations: EMPTY_LOCATIONS, loading: false, error: '', warning: '', status: 'pending', queriedAt: '',
  })
  const [refreshKey, setRefreshKey] = useState(0)
  const handledRefreshKey = useRef(0)
  const refresh = useCallback(() => setRefreshKey((value) => value + 1), [])
  const latitude = location?.latitude
  const longitude = location?.longitude
  const requestKey = Number.isFinite(latitude) && Number.isFinite(longitude)
    ? `${latitude.toFixed(4)},${longitude.toFixed(4)}`
    : ''

  useEffect(() => {
    if (!requestKey) return undefined
    const controller = new AbortController()
    const cached = readCache(requestKey)
    setResult({
      key: requestKey,
      locations: cached?.locations ?? EMPTY_LOCATIONS,
      loading: true,
      error: '',
      warning: '',
      status: cached ? 'cache' : 'loading',
      queriedAt: cached?.queriedAt ?? '',
    })

    Promise.resolve().then(async () => {
      if (controller.signal.aborted) return
      try {
        const forceRefresh = refreshKey > handledRefreshKey.current
        const response = await getMappedMarkets(latitude, longitude, controller.signal, forceRefresh)
        if (!controller.signal.aborted) {
          handledRefreshKey.current = refreshKey
          const queriedAt = new Date().toISOString()
          const nextResult = {
            key: requestKey,
            locations: response.locations,
            loading: false,
            error: '',
            warning: response.warning,
            status: response.status,
            queriedAt,
          }
          if (response.status === 'connected') {
            writeCache(requestKey, { locations: response.locations, queriedAt })
          }
          setResult(nextResult)
        }
      } catch (error) {
        if (error.name !== 'AbortError' && !controller.signal.aborted) {
          handledRefreshKey.current = refreshKey
          setResult({
            key: requestKey,
            locations: cached?.locations ?? EMPTY_LOCATIONS,
            loading: false,
            error: '',
            warning: cached
              ? 'Overpass no está disponible; se conservan los puntos mapeados en caché.'
              : 'Overpass no está disponible; se muestran puntos locales de referencia, no mercados verificados.',
            status: cached ? 'cache' : 'fallback',
            queriedAt: cached?.queriedAt ?? '',
          })
        }
      }
    })
    return () => controller.abort()
  }, [latitude, longitude, requestKey, refreshKey])

  return requestKey === result.key
    ? { ...result, refresh }
    : { ...result, locations: EMPTY_LOCATIONS, loading: Boolean(requestKey), error: '', warning: '', status: requestKey ? 'loading' : 'pending', queriedAt: '', refresh }
}
