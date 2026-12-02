import { fetchJsonResilient } from './resilientJson'

const CURRENT_URL = 'https://api.open-meteo.com/v1/forecast'
const HISTORICAL_URL = 'https://archive-api.open-meteo.com/v1/archive'

const numberOrNull = (value) => Number.isFinite(value) ? value : null
const average = (values) => values.length
  ? values.reduce((sum, value) => sum + value, 0) / values.length
  : null

function formatMonth(period) {
  const date = new Date(`${period}-01T00:00:00Z`)
  return new Intl.DateTimeFormat('es-MX', {
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC',
  }).format(date).replace('.', '')
}

export function describeWeatherCode(code) {
  const descriptions = {
    0: 'Despejado',
    1: 'Mayormente despejado',
    2: 'Parcialmente nublado',
    3: 'Nublado',
    45: 'Niebla',
    48: 'Niebla engelante',
    51: 'Llovizna ligera',
    53: 'Llovizna moderada',
    55: 'Llovizna intensa',
    56: 'Llovizna engelante ligera',
    57: 'Llovizna engelante intensa',
    61: 'Lluvia ligera',
    63: 'Lluvia moderada',
    65: 'Lluvia intensa',
    66: 'Lluvia engelante ligera',
    67: 'Lluvia engelante intensa',
    71: 'Nevada ligera',
    73: 'Nevada moderada',
    75: 'Nevada intensa',
    77: 'Granos de nieve',
    80: 'Chubascos ligeros',
    81: 'Chubascos moderados',
    82: 'Chubascos intensos',
    85: 'Chubascos de nieve ligeros',
    86: 'Chubascos de nieve intensos',
    95: 'Tormenta',
    96: 'Tormenta con granizo ligero',
    99: 'Tormenta con granizo intenso',
  }
  return Number.isInteger(code) ? descriptions[code] ?? null : null
}

async function fetchJson(url, signal, ttlMs) {
  return fetchJsonResilient(url, {
    signal,
    label: 'Open-Meteo',
    timeoutMs: 15000,
    retries: 1,
    ttlMs,
    staleMs: 30 * 24 * 60 * 60 * 1000,
  })
}

function weatherParams(latitude, longitude, fields) {
  return new URLSearchParams({
    latitude: Number(latitude).toFixed(3),
    longitude: Number(longitude).toFixed(3),
    timezone: 'auto',
    ...fields,
  })
}

function formatDay(period) {
  return new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${period}T00:00:00Z`)).replace('.', '')
}

async function fetchCurrentWeather(latitude, longitude, signal) {
  const params = weatherParams(latitude, longitude, {
    forecast_days: '7',
    current: [
      'temperature_2m',
      'relative_humidity_2m',
      'precipitation',
      'wind_speed_10m',
      'apparent_temperature',
      'weather_code',
    ].join(','),
    daily: [
      'temperature_2m_mean',
      'relative_humidity_2m_mean',
      'precipitation_sum',
      'wind_speed_10m_mean',
      'weather_code',
    ].join(','),
  })
  const response = await fetchJson(`${CURRENT_URL}?${params}`, signal, 10 * 60 * 1000)
  const result = response.data
  const current = result.current
  if (!current || typeof current !== 'object') {
    throw new Error('Open-Meteo no devolvió condiciones actuales')
  }

  const weatherCode = numberOrNull(current.weather_code)
  const forecastDays = (result.daily?.time ?? []).map((period, index) => ({
    period,
    month: formatDay(period),
    temperature: numberOrNull(result.daily.temperature_2m_mean?.[index]),
    humidity: numberOrNull(result.daily.relative_humidity_2m_mean?.[index]),
    precipitation: numberOrNull(result.daily.precipitation_sum?.[index]),
    wind: numberOrNull(result.daily.wind_speed_10m_mean?.[index]),
    weatherCode: numberOrNull(result.daily.weather_code?.[index]),
  }))
  const currentDate = typeof current.time === 'string' ? current.time.slice(0, 10) : ''
  const todayIndex = forecastDays.findIndex((day) => day.period === currentDate)
  const forecastTemperatures = forecastDays
    .map(({ temperature }) => temperature)
    .filter(Number.isFinite)
  return {
    current: {
      temperature: numberOrNull(current.temperature_2m),
      humidity: numberOrNull(current.relative_humidity_2m),
      precipitation: numberOrNull(result.daily?.precipitation_sum?.[todayIndex]),
      precipitationLastHour: numberOrNull(current.precipitation),
      wind: numberOrNull(current.wind_speed_10m),
      feelsLike: numberOrNull(current.apparent_temperature),
      weatherCode,
      condition: describeWeatherCode(weatherCode),
      observedAt: typeof current.time === 'string' ? current.time : null,
      timezone: typeof result.timezone === 'string' ? result.timezone : null,
    },
    quickForecast: {
      daily: forecastDays,
      range: forecastTemperatures.length
        ? `${Math.round(Math.min(...forecastTemperatures))}° — ${Math.round(Math.max(...forecastTemperatures))}°C`
        : null,
    },
    sourceStatus: response.status,
    warning: response.warning,
  }
}

async function fetchHistoricalWeather(latitude, longitude, signal) {
  const now = new Date()
  const endDate = new Date(Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() - 5,
  ))
  const startDate = new Date(Date.UTC(endDate.getUTCFullYear() - 5, endDate.getUTCMonth(), endDate.getUTCDate()))
  const formatDate = (date) => date.toISOString().slice(0, 10)
  const params = weatherParams(latitude, longitude, {
    daily: [
      'temperature_2m_mean',
      'relative_humidity_2m_mean',
      'precipitation_sum',
      'wind_speed_10m_mean',
    ].join(','),
    start_date: formatDate(startDate),
    end_date: formatDate(endDate),
  })
  const response = await fetchJson(`${HISTORICAL_URL}?${params}`, signal, 24 * 60 * 60 * 1000)
  const result = response.data
  if (!result.daily?.time?.length) {
    throw new Error('Open-Meteo no devolvió datos históricos')
  }
  const currentMonth = now.toISOString().slice(0, 7)
  const monthly = aggregateDailyData(result.daily)
    .filter((month) => month.period < currentMonth)

  const annualComparison = [...new Map(monthly.map((month) => [month.period.slice(0, 4), month])).keys()]
  const annualRows = []
  for (const year of annualComparison) {
    const yearRows = monthly.filter((month) => month.period.startsWith(`${year}-`))
    if (!yearRows.length) continue
    const previousRows = annualRows
    const temperatures = yearRows.map((month) => month.temperature).filter(Number.isFinite)
    const precipitations = yearRows.map((month) => month.precipitation).filter(Number.isFinite)
    const winds = yearRows.map((month) => month.wind).filter(Number.isFinite)
    const temperatureMean = temperatures.length ? average(temperatures) : null
    const precipTotal = precipitations.length ? precipitations.reduce((sum, value) => sum + value, 0) : null
    const windMean = winds.length ? average(winds) : null
    const previousTemperature = previousRows.length
      ? average(previousRows.map((row) => row.temperatureMean).filter(Number.isFinite))
      : null
    const previousPrecip = previousRows.length
      ? average(previousRows.map((row) => row.precipitationTotal).filter(Number.isFinite))
      : null
    const previousWind = previousRows.length
      ? average(previousRows.map((row) => row.windMean).filter(Number.isFinite))
      : null
    const dispersion = (values) => values.length > 1
      ? Math.sqrt(values.reduce((sum, value) => sum + (value - average(values)) ** 2, 0) / (values.length - 1))
      : 0
    const variation = (recent, previous) => previous === null || previous === 0
      ? null
      : (recent - previous) / Math.abs(previous) * 100
    annualRows.push({
      year: Number(year),
      monthsAvailable: yearRows.length,
      monthsExpected: 12,
      dataComplete: yearRows.length === 12,
      temperatureMean: numberOrNull(temperatureMean),
      precipitationTotal: numberOrNull(precipTotal),
      windMean: numberOrNull(windMean),
      temperatureVariationPct: temperatureMean === null ? null : numberOrNull(variation(temperatureMean, previousTemperature)),
      precipitationVariationPct: precipTotal === null ? null : numberOrNull(variation(precipTotal, previousPrecip)),
      windVariationPct: windMean === null ? null : numberOrNull(variation(windMean, previousWind)),
      temperatureDispersion: dispersion(temperatures),
      precipitationDispersion: dispersion(precipitations),
    })
  }
  return {
    monthly,
    annualComparison: annualRows,
    periodStart: result.daily.time[0],
    periodEnd: result.daily.time[result.daily.time.length - 1],
    sourceStatus: response.status,
    warning: response.warning,
  }
}

function aggregateDailyData(daily) {
  const groups = new Map()
  const fields = [
    ['temperature_2m_mean', 'temperatures'],
    ['relative_humidity_2m_mean', 'humidities'],
    ['precipitation_sum', 'precipitations'],
    ['wind_speed_10m_mean', 'winds'],
  ]

  daily.time.forEach((date, index) => {
    const period = date.slice(0, 7)
    if (!/^\d{4}-\d{2}$/.test(period)) return
    let group = groups.get(period)
    if (!group) {
      group = {
        period,
        temperatures: [],
        humidities: [],
        precipitations: [],
        winds: [],
        weatherCodes: new Map(),
        days: 0,
      }
      groups.set(period, group)
    }
    group.days += 1
    for (const [key, valuesKey] of fields) {
      const value = daily[key]?.[index]
      if (!Number.isFinite(value)) continue
      group[valuesKey].push(value)
    }
    const weatherCode = daily.weather_code?.[index]
    if (Number.isInteger(weatherCode)) {
      group.weatherCodes.set(weatherCode, (group.weatherCodes.get(weatherCode) ?? 0) + 1)
    }
  })

  return [...groups.values()].map((group) => {
    const dominantWeatherCode = [...group.weatherCodes.entries()]
      .sort((left, right) => right[1] - left[1])[0]?.[0] ?? null
    return {
      period: group.period,
      month: formatMonth(group.period),
      temperature: average(group.temperatures),
      humidity: average(group.humidities),
      precipitation: group.precipitations.length
        ? group.precipitations.reduce((sum, value) => sum + value, 0)
        : null,
      wind: average(group.winds),
      weatherCode: dominantWeatherCode,
      condition: describeWeatherCode(dominantWeatherCode),
      days: group.days,
    }
  })
}

function makeChart(history, quickForecast) {
  const historicRows = (history?.monthly ?? []).map((month) => ({
    ...month,
    historico: month.temperature,
    predicción: null,
    humedadHistorica: month.humidity,
    humedadPronostico: null,
  }))
  const forecastRows = (quickForecast?.daily ?? []).map((month) => ({
    ...month,
    historico: null,
    predicción: month.temperature,
    humedadHistorica: null,
    humedadPronostico: month.humidity,
  }))
  return [...historicRows, ...forecastRows]
}

function sourceResult(name, url, response, error) {
  const status = response?.sourceStatus ?? 'error'
  return {
    name,
    url,
    status,
    connected: status === 'connected',
    error: response?.warning ?? (error instanceof Error ? error.message : error ? String(error) : ''),
  }
}

export async function getClimateOutlook({ latitude, longitude }, signal, onProgress) {
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new TypeError('Se requieren coordenadas válidas para consultar el clima')
  }

  let quickResponse = null
  let quickError = null
  try {
    quickResponse = await fetchCurrentWeather(latitude, longitude, signal)
  } catch (error) {
    if (error.name === 'AbortError' || signal?.aborted) throw error
    quickError = error
  }
  const current = quickResponse?.current ?? null
  const quickForecast = quickResponse?.quickForecast ?? null
  const fastSources = {
    current: sourceResult(
      'Open-Meteo Forecast API · actual',
      'https://open-meteo.com/en/docs',
      quickResponse,
      quickError,
    ),
    quickForecast: sourceResult(
      'Open-Meteo Forecast API · 7 días',
      'https://open-meteo.com/en/docs',
      quickResponse,
      quickError,
    ),
    historical: {
      name: 'Open-Meteo Historical Weather API · reanalysis',
      url: 'https://open-meteo.com/en/docs/historical-weather-api',
      status: 'loading',
      connected: false,
      error: '',
    },
  }
  const fastOutlook = {
    current,
    quickForecast,
    historical: null,
    chart: makeChart(null, quickForecast),
    range: quickForecast?.range ?? null,
    sources: fastSources,
  }
  onProgress?.(fastOutlook)

  let historical = null
  let historicalError = null
  try {
    historical = await fetchHistoricalWeather(latitude, longitude, signal)
  } catch (error) {
    if (error.name === 'AbortError' || signal?.aborted) throw error
    historicalError = error
  }
  if (signal?.aborted) {
    const error = new Error('Consulta cancelada')
    error.name = 'AbortError'
    throw error
  }

  const sources = {
    ...fastSources,
    historical: sourceResult(
      'Open-Meteo Historical Weather API · reanalysis',
      'https://open-meteo.com/en/docs/historical-weather-api',
      historical,
      historicalError,
    ),
  }
  const completeOutlook = {
    ...fastOutlook,
    historical,
    chart: makeChart(historical, quickForecast),
    sources,
  }
  onProgress?.(completeOutlook)
  if (!current && !historical) {
    throw new Error(Object.values(sources).map(({ error }) => error).filter(Boolean).join(' · '))
  }
  return completeOutlook
}
