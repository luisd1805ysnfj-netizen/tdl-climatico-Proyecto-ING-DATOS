import { useCallback, useEffect, useMemo, useState } from 'react'
import { getClimateOutlook } from '../services/openMeteo'

const CACHE_PREFIX = 'clima-outlook-v1:'
const CACHE_MAX_AGE = 30 * 24 * 60 * 60 * 1000

function coordinateKey(location) {
  if (!Number.isFinite(location?.latitude) || !Number.isFinite(location?.longitude)) return null
  return `${location.latitude.toFixed(3)},${location.longitude.toFixed(3)}`
}

function readCache(key) {
  if (!key) return null
  try {
    const cached = JSON.parse(localStorage.getItem(`${CACHE_PREFIX}${key}`) || 'null')
    if (!cached?.savedAt || Date.now() - cached.savedAt > CACHE_MAX_AGE) return null
    return cached.outlook ?? null
  } catch {
    return null
  }
}

function cacheStatus(outlook) {
  if (!outlook) return null
  const sources = Object.fromEntries(
    Object.entries(outlook.sources ?? {}).map(([key, source]) => {
      const available = key === 'current'
        ? Boolean(outlook.current)
        : key === 'quickForecast'
          ? Boolean(outlook.quickForecast)
          : Boolean(outlook.historical)
      return [key, {
        ...source,
        status: available ? 'cache' : 'pending',
        connected: false,
        error: '',
      }]
    }),
  )
  return { ...outlook, sources }
}

export function useClimateOutlook(location) {
  const [refreshKey, setRefreshKey] = useState(0)
  const refresh = useCallback(() => setRefreshKey((value) => value + 1), [])
  const key = coordinateKey(location)
  const latitude = key ? Number(location.latitude.toFixed(3)) : null
  const longitude = key ? Number(location.longitude.toFixed(3)) : null
  const requestKey = useMemo(() => (key ? `${key}:${refreshKey}` : ''), [key, refreshKey])
  const cachedOutlook = useMemo(() => readCache(key), [key])
  const [result, setResult] = useState({
    requestKey: '',
    outlook: null,
    loading: false,
    error: '',
  })

  useEffect(() => {
    if (!key) {
      setResult({ requestKey, outlook: null, loading: false, error: '' })
      return undefined
    }

    const controller = new AbortController()
    let active = true
    const cached = readCache(key)
    setResult({
      requestKey,
      outlook: cacheStatus(cached),
      loading: true,
      error: '',
    })

    const updateOutlook = (outlook) => {
      if (!active) return
      setResult({ requestKey, outlook, loading: true, error: '' })
      const sources = Object.values(outlook.sources ?? {})
      if (!sources.length || sources.some((source) => source.status !== 'connected')) return
      try {
        localStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify({
          savedAt: Date.now(),
          outlook,
        }))
      } catch {
        // The live response remains usable when storage is unavailable or full.
      }
    }

    getClimateOutlook({ latitude, longitude }, controller.signal, updateOutlook)
      .then((outlook) => {
        if (active) setResult({ requestKey, outlook, loading: false, error: '' })
      })
      .catch((error) => {
        if (!active || error.name === 'AbortError') return
        setResult((previous) => ({
          requestKey,
          outlook: previous.requestKey === requestKey ? previous.outlook : cacheStatus(cached),
          loading: false,
          error: error.message,
        }))
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [key, latitude, longitude, requestKey])

  const isCurrentRequest = result.requestKey === requestKey
  const outlook = isCurrentRequest ? result.outlook : cacheStatus(cachedOutlook)
  return {
    outlook,
    loading: !isCurrentRequest || result.loading,
    error: isCurrentRequest ? result.error : '',
    refresh,
  }
}
