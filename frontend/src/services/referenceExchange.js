import { fetchJsonResilient } from './resilientJson'

const EXCHANGE_RATE_URL = 'https://api.frankfurter.dev/v2/rate/mxn/usd'

export async function getReferenceExchangeRate(signal) {
  const response = await fetchJsonResilient(EXCHANGE_RATE_URL, {
    signal,
    label: 'Frankfurter',
    timeoutMs: 15000,
    retries: 1,
    ttlMs: 24 * 60 * 60 * 1000,
    staleMs: 30 * 24 * 60 * 60 * 1000,
  })
  const result = response.data
  if (!Number.isFinite(result.rate) || result.rate <= 0 ||
      typeof result.date !== 'string' || Number.isNaN(Date.parse(result.date))) {
    throw new Error('Frankfurter devolvió un tipo de cambio de referencia inválido')
  }
  return {
    mxnToUsd: result.rate,
    date: result.date,
    source: 'Frankfurter',
    url: 'https://frankfurter.dev/',
    sourceStatus: response.status,
    warning: response.warning,
  }
}
