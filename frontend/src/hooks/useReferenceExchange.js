import { useCallback, useEffect, useRef, useState } from 'react'
import { getReferenceExchangeRate } from '../services/referenceExchange'

const CACHE_KEY = 'reference-exchange-v1'
const CACHE_MAX_AGE = 30 * 24 * 60 * 60 * 1000

function readCache() {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null')
    return cached?.savedAt && Date.now() - cached.savedAt <= CACHE_MAX_AGE
      ? { ...cached.rate, sourceStatus: 'cache' }
      : null
  } catch {
    return null
  }
}

export function useReferenceExchange() {
  const [rate, setRate] = useState(readCache)
  const rateRef = useRef(rate)
  const [status, setStatus] = useState(() => (readCache() ? 'cache' : 'pending'))
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [warning, setWarning] = useState('')

  const refresh = useCallback(async (signal) => {
    setLoading(true)
    setError('')
    try {
      const result = await getReferenceExchangeRate(signal)
      if (!signal?.aborted) {
        rateRef.current = result
        setRate(result)
        setStatus(result.sourceStatus)
        setWarning(result.warning)
        if (result.sourceStatus === 'connected') {
          try {
            localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), rate: result }))
          } catch {
            setWarning((previous) => previous || 'No se pudo guardar la referencia en caché local.')
          }
        }
      }
    } catch (requestError) {
      if (requestError.name !== 'AbortError' && !signal?.aborted) {
        if (rateRef.current) {
          setStatus('cache')
          setWarning('Frankfurter no está disponible; se conserva la tasa de referencia guardada.')
        } else {
          setError(requestError instanceof Error ? requestError.message : String(requestError))
          setStatus('error')
        }
      }
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    Promise.resolve().then(() => refresh(controller.signal))
    return () => controller.abort()
  }, [refresh])

  return { rate, status, loading, error, warning, refresh }
}
