import { createElement, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MapContainer, TileLayer, Marker, Polyline, Popup, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import {
  Activity, Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudSnow, CloudSun, CloudRain, Droplets, Leaf, MapPin,
  Search, ThermometerSun, Users, Wind,
  X, Database, RefreshCw, ChevronLeft, ChevronRight, Menu, LocateFixed, MapPinned, Sun,
  Clock3, ExternalLink, Route as RouteIcon,
} from 'lucide-react'
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip as ChartTooltip,
  XAxis, YAxis, Line,
} from 'recharts'
import { crops, regions } from './data/agtechData'
import referenceCatalog from './data/referenceCatalog.json'
import { useMarketPricesAPI } from './hooks/useMarketPricesAPI'
import { useClimateOutlook } from './hooks/useClimateOutlook'
import { useCropRequirements } from './hooks/useCropRequirements'
import { useMappedMarkets } from './hooks/useMappedMarkets'
import { useReferenceExchange } from './hooks/useReferenceExchange'
import { calculateClimateSuitability } from './services/cropRequirements'
import { getRouteAlternatives } from './services/tollRoutingService'

const cropIcons = {
  Zanahoria: '🥕', Cebolla: '🧅', Zarzamora: '🫐', Maíz: '🌽', Tomate: '🍅',
  Aguacate: '🥑', Limón: '🍋', Fresa: '🍓', 'Chile Jalapeño': '🌶️', Papa: '🥔',
  Pepino: '🥒', Brócoli: '🥦', Mango: '🥭', Plátano: '🍌', Calabacita: '🥒', Uva: '🍇',
  Coco: '🥥', Papaya: '🍈', Sandía: '🍉', Melón: '🍈', 'Chile verde': '🫑',
}

const unavailableMessage = 'Dato no disponible / Pendiente de conexión a API oficial'
const referenceOnlyMessage = 'Referencia orientativa, no oficial; no es una cotización ni una oferta de compra.'
const regionalAverageSeries = 'Promedio regional América (promedio simple)'
const CURRENT_PRICE_QUARTER = '2026-T4'
const DEFAULT_MAP_CENTER = [19.2433, -103.725]
const DEFAULT_MAP_ZOOM = 8
const MIN_MAP_ZOOM = 2
const MAX_MAP_ZOOM = 18
const MAP_BOUNDS = [[-85.05112878, -180], [85.05112878, 180]]

function isValidMapPoint(point) {
  return Array.isArray(point)
    && point.length >= 2
    && Number.isFinite(point[0])
    && Number.isFinite(point[1])
    && point[0] >= -90
    && point[0] <= 90
    && point[1] >= -180
    && point[1] <= 180
}

function isValidMapLocation(location) {
  return isValidMapPoint([location?.lat, location?.lng])
}

function findCropPriceSeries(payload, cropName, region, country) {
  const candidates = (payload?.precios_cultivos?.series ?? []).filter((series) =>
    series.cultivo === cropName
    && normalizeText(series.fuente ?? '').includes('faostat')
    && series.moneda === 'USD'
    && series.frecuencia === 'anual'
    && getPriceUnitDivisor(series.unidad) !== null
    && latestFaostatPricePoint(series),
  )
  const latestSeries = (seriesList) => [...seriesList].sort((left, right) =>
    String(latestFaostatPricePoint(right).periodo).localeCompare(
      String(latestFaostatPricePoint(left).periodo),
    ),
  )[0] ?? null
  const exactCountrySeries = normalizeText(country ?? '').trim()
    ? candidates.filter((series) => countryMatches(series.detalle_region, country))
    : []
  const sameRegionSeries = candidates.filter((series) => series.region === region)
  const regionalAverage = sameRegionSeries.filter((series) =>
    series.detalle_region === regionalAverageSeries,
  )
  return latestSeries(exactCountrySeries.filter((series) => series.region === region))
    ?? latestSeries(exactCountrySeries)
    ?? latestSeries(regionalAverage)
    ?? latestSeries(sameRegionSeries)
    ?? latestSeries(candidates)
}

function getPriceUnitDivisor(unit) {
  const normalizedUnit = normalizeText(unit ?? '')
  if (normalizedUnit.includes('ton')) return 1000
  if (normalizedUnit === 'kg' || normalizedUnit.includes('kilogram') || /\/\s*kg$/.test(normalizedUnit)) return 1
  return null
}

function latestFaostatPricePoint(series) {
  return (series?.historial ?? [])
    .filter((point) =>
      /^\d{4}$/.test(String(point.periodo))
      && Number.isFinite(point.precio)
      && point.precio >= 0,
    )
    .sort((left, right) => String(left.periodo).localeCompare(String(right.periodo)))
    .slice(-1)[0] ?? null
}

function faostatAnnualPricesPerKg(series) {
  const divisor = getPriceUnitDivisor(series?.unidad)
  if (!divisor) return []
  return (series.historial ?? [])
    .filter((point) => /^\d{4}$/.test(point.periodo) && Number.isFinite(point.precio) && point.precio >= 0)
    .map((point) => ({
      year: Number(point.periodo),
      usdPerKg: point.precio / divisor,
    }))
    .sort((left, right) => left.year - right.year)
}

function countryMatches(left, right) {
  const aliases = [
    ['mexico', 'méxico'],
    ['united states', 'united states of america', 'usa', 'estados unidos'],
    ['brazil', 'brasil'],
    ['peru', 'perú'],
    ['bolivia', 'bolivia (plurinational state of)'],
    ['venezuela', 'venezuela (bolivarian republic of)'],
  ]
  const normalizedLeft = normalizeText(left ?? '').trim()
  const normalizedRight = normalizeText(right ?? '').trim()
  return normalizedLeft === normalizedRight || aliases.some((group) =>
    group.some((name) => normalizeText(name) === normalizedLeft)
    && group.some((name) => normalizeText(name) === normalizedRight),
  )
}

function createFaostatPriceSimulation(payload, cropName, country) {
  const candidates = (payload?.precios_cultivos?.series ?? []).filter((series) =>
    series.cultivo === cropName
    && series.fuente?.includes('FAOSTAT')
    && series.moneda === 'USD'
    && series.frecuencia === 'anual'
    && ['América', 'México'].includes(series.region)
    && faostatAnnualPricesPerKg(series).length,
  )
  if (!candidates.length) return { status: 'unavailable' }

  const exact = candidates.find((series) =>
    series.detalle_region !== regionalAverageSeries
    && countryMatches(series.detalle_region, country),
  )
  const regional = candidates.find((series) =>
    series.detalle_region === regionalAverageSeries,
  )
  const alternatives = candidates
    .filter((series) => series !== exact && series.detalle_region !== regionalAverageSeries)
    .sort((left, right) => {
      const leftHistory = faostatAnnualPricesPerKg(left)
      const rightHistory = faostatAnnualPricesPerKg(right)
      return rightHistory[rightHistory.length - 1].year - leftHistory[leftHistory.length - 1].year
        || rightHistory.length - leftHistory.length
    })
  const completeCandidates = [exact, regional, ...alternatives]
    .filter((series) => series && faostatAnnualPricesPerKg(series).length >= 5)
  const series = completeCandidates[0] ?? exact ?? regional ?? alternatives[0]
  if (!series) return { status: 'unavailable' }

  const history = faostatAnnualPricesPerKg(series)
  const window = history.slice(-5)
  const latest = history[history.length - 1]
  const fallback = series !== exact
  const fallbackLabel = !fallback
    ? ''
    : series.detalle_region === regionalAverageSeries
      ? 'Respaldo: promedio simple de América; no representa el país seleccionado.'
      : `Respaldo: serie nacional de ${series.detalle_region}; no coincide con el país seleccionado.`
  if (window.length < 5) {
    return { status: 'insufficient', latest, series, window, fallbackLabel }
  }

  const values = window.map((point) => point.usdPerKg)
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1)
  const standardDeviation = Math.sqrt(variance)
  return {
    status: 'ready',
    mean,
    lower: Math.max(0, mean - standardDeviation),
    upper: mean + standardDeviation,
    standardDeviation,
    window,
    latest,
    series,
    fallbackLabel,
  }
}

function formatSimulationPrice(value, exchangeRate) {
  if (!Number.isFinite(value)) return 'Dato no disponible'
  const mxn = Number.isFinite(exchangeRate?.mxnToUsd) && exchangeRate.mxnToUsd > 0
    ? ` · ≈${(value / exchangeRate.mxnToUsd).toFixed(2)} MXN/kg`
    : ''
  return `${value.toFixed(3)} USD/kg${mxn}`
}

function formatProjection(series, horizon) {
  if (!series) return 'Sin precios curados de esta región.'
  if (horizon === 'a_cosecha' && !series.dias_cosecha_estimados) {
    return 'Tiempo de cosecha sin fuente validada; no se proyecta.'
  }
  const projection = series?.proyecciones?.[horizon]
  if (!projection) {
    if (horizon === 'hoy' && series.historial?.length) {
      const latest = series.historial[series.historial.length - 1]
      return `Último dato reportado (${latest.periodo}), no es precio de hoy: ${latest.precio.toFixed(2)} ${series.moneda}/${series.unidad}`
    }
    if (series.frecuencia === 'anual' && ['una_semana', 'un_mes'].includes(horizon)) {
      return 'Fuente anual: no permite estimar horizontes menores a un año.'
    }
    return `Sin predicción: se requieren ${series.frecuencia === 'anual' ? 'al menos 5 datos anuales' : '60 meses'} de precios reportados.`
  }
  if (projection.tipo === 'ultimo_dato_observado') {
    return `Último dato anual (${projection.fecha_objetivo}), no es precio de hoy: ${projection.estimado.toFixed(2)} ${series.moneda}/${series.unidad}`
  }
  return `${projection.estimado.toFixed(2)} ${series.moneda}/${series.unidad} · IC aprox. ${projection.limite_inferior_95.toFixed(2)}–${projection.limite_superior_95.toFixed(2)}`
}

function formatPricePerKg(value, exchangeRate) {
  if (!Number.isFinite(value)) return '—'
  const mxnPerKg = Number.isFinite(exchangeRate) && exchangeRate > 0 ? value / exchangeRate : null
  return `${value.toFixed(2)} USD/kg${mxnPerKg === null ? '' : ` · ≈${mxnPerKg.toFixed(2)} MXN/kg`}`
}

function formatPriceRange(lower, upper, exchangeRate) {
  if (!Number.isFinite(lower) || !Number.isFinite(upper)) return null
  const minimum = Math.min(lower, upper)
  const maximum = Math.max(lower, upper)
  const usdRange = `${minimum.toFixed(2)}–${maximum.toFixed(2)} USD/kg`
  const mxnRange = Number.isFinite(exchangeRate) && exchangeRate > 0
    ? ` · ≈${(minimum / exchangeRate).toFixed(2)}–${(maximum / exchangeRate).toFixed(2)} MXN/kg`
    : ''
  return `${usdRange}${mxnRange}`
}

function formatPValue(value) {
  if (!Number.isFinite(value)) return 'no disponible'
  if (value === 0) return '< 0.000001'
  return value < 0.000001 ? value.toExponential(2) : value.toFixed(6)
}

function parseQuarter(period) {
  const quarterly = /^(\d{4})-T([1-4])$/.exec(period ?? '')
  if (quarterly) return { year: Number(quarterly[1]), quarter: Number(quarterly[2]) }
  const monthly = /^(\d{4})-(\d{2})$/.exec(period ?? '')
  if (monthly && Number(monthly[2]) >= 1 && Number(monthly[2]) <= 12) {
    return { year: Number(monthly[1]), quarter: Math.floor((Number(monthly[2]) - 1) / 3) + 1 }
  }
  const annual = /^(\d{4})$/.exec(period ?? '')
  return annual ? { year: Number(annual[1]), quarter: 4 } : null
}

function createAnnualQuarterlyRows(series, convertPrice, latestReportedYear) {
  const anchorsByYear = new Map()
  for (const point of series?.historial ?? []) {
    if (!/^\d{4}$/.test(point.periodo) || !Number.isFinite(point.precio)) continue
    anchorsByYear.set(Number(point.periodo), {
      year: Number(point.periodo),
      price: point.precio,
      lower: point.precio,
      upper: point.precio,
      reported: true,
    })
  }
  for (const point of series?.puente_hasta_2026 ?? []) {
    const year = Number(point.fecha_objetivo)
    if (!Number.isInteger(year) || !Number.isFinite(point.estimado) || anchorsByYear.has(year)) continue
    anchorsByYear.set(year, {
      year,
      price: point.estimado,
      lower: point.limite_inferior_95,
      upper: point.limite_superior_95,
      reported: false,
    })
  }
  const forecast = series?.proyecciones?.un_anio
  const forecastYear = Number(forecast?.fecha_objetivo)
  if (Number.isInteger(forecastYear) && Number.isFinite(forecast.estimado) && !anchorsByYear.has(forecastYear)) {
    anchorsByYear.set(forecastYear, {
      year: forecastYear,
      price: forecast.estimado,
      lower: forecast.limite_inferior_95,
      upper: forecast.limite_superior_95,
      reported: false,
    })
  }

  const anchors = [...anchorsByYear.values()].sort((left, right) => left.year - right.year)
  const interpolate = (quarterIndex, key) => {
    const left = [...anchors].reverse().find((point) => point.year * 4 + 3 <= quarterIndex)
    const right = anchors.find((point) => point.year * 4 + 3 >= quarterIndex)
    if (!left || !right || !Number.isFinite(left[key]) || !Number.isFinite(right[key])) return null
    if (left.year === right.year) return left[key]
    const leftIndex = left.year * 4 + 3
    const rightIndex = right.year * 4 + 3
    return left[key] + (right[key] - left[key]) * ((quarterIndex - leftIndex) / (rightIndex - leftIndex))
  }

  return Array.from({ length: (2027 - 2016 + 1) * 4 }, (_, index) => {
    const year = 2016 + Math.floor(index / 4)
    const quarter = index % 4 + 1
    const quarterIndex = year * 4 + quarter - 1
    const annualPoint = anchorsByYear.get(year)
    const reported = quarter === 4 && annualPoint?.reported ? annualPoint : null
    const estimate = interpolate(quarterIndex, 'price')
    const isFuture = year > latestReportedYear
    const lower = isFuture ? interpolate(quarterIndex, 'lower') : null
    const upper = isFuture ? interpolate(quarterIndex, 'upper') : null
    const lowerKg = Number.isFinite(lower) ? convertPrice(lower) : null
    const upperKg = Number.isFinite(upper) ? convertPrice(upper) : null
    return {
      periodo: `${year}-T${quarter}`,
      historico: reported ? convertPrice(reported.price) : null,
      originalHistorico: reported?.price ?? null,
      noOficial: Number.isFinite(estimate) ? convertPrice(estimate) : null,
      noOficialEsAncla: Boolean(reported),
      esProyeccion: isFuture,
      inferior: lowerKg,
      superior: upperKg,
      incertidumbre: lowerKg !== null && upperKg !== null ? Math.max(0, upperKg - lowerKg) : null,
    }
  })
}

function createSubannualQuarterlyRows(series, convertPrice) {
  const grouped = new Map()
  const projections = new Map()
  for (const point of series?.historial ?? []) {
    const period = parseQuarter(point.periodo)
    if (!period || period.year < 2016 || period.year > 2027 || !Number.isFinite(point.precio)) continue
    const key = `${period.year}-T${period.quarter}`
    const count = Number.isFinite(point.observaciones) && point.observaciones > 0 ? point.observaciones : 1
    const group = grouped.get(key) ?? { weightedPrice: 0, count: 0 }
    group.weightedPrice += point.precio * count
    group.count += count
    grouped.set(key, group)
  }
  for (const point of Object.values(series?.proyecciones ?? {})) {
    if (!point || !Number.isFinite(point.estimado)) continue
    const period = parseQuarter(point.fecha_objetivo)
    if (!period || period.year < 2016 || period.year > 2027) continue
    projections.set(`${period.year}-T${period.quarter}`, point)
  }
  const rows = new Map(Array.from({ length: (2027 - 2016 + 1) * 4 }, (_, index) => {
    const year = 2016 + Math.floor(index / 4)
    const quarter = index % 4 + 1
    const periodo = `${year}-T${quarter}`
    const group = grouped.get(periodo)
    const projection = projections.get(periodo)
    const value = group ? group.weightedPrice / group.count : null
    const lower = Number.isFinite(projection?.limite_inferior_95)
      ? convertPrice(projection.limite_inferior_95)
      : null
    const upper = Number.isFinite(projection?.limite_superior_95)
      ? convertPrice(projection.limite_superior_95)
      : null
    return [periodo, {
      periodo,
      historico: Number.isFinite(value) ? convertPrice(value) : null,
      originalHistorico: value,
      noOficial: Number.isFinite(projection?.estimado) ? convertPrice(projection.estimado) : null,
      noOficialEsAncla: Boolean(group) || projection?.tipo === 'ultimo_dato_observado',
      esProyeccion: Boolean(projection && projection.tipo !== 'ultimo_dato_observado'),
      inferior: lower,
      superior: upper,
      incertidumbre: lower !== null && upper !== null ? Math.max(0, upper - lower) : null,
    }]
  }))
  return [...rows.values()]
}

function convertFaostatPriceToUsdPerKg(series, value) {
  if (!Number.isFinite(value) || series?.moneda !== 'USD') return null
  const divisor = getPriceUnitDivisor(series.unidad)
  return divisor ? value / divisor : null
}

function createQuarterPriceEstimate(series, targetQuarter) {
  if (!series) return null
  const latestReportedYear = (series.historial ?? []).reduce((latest, point) => {
    const year = Number(point.periodo)
    return /^\d{4}$/.test(String(point.periodo))
      && Number.isFinite(point.precio)
      && point.precio >= 0
      ? Math.max(latest, year)
      : latest
  }, 0)
  const convertPrice = (value) => convertFaostatPriceToUsdPerKg(series, value)
  const rows = series.frecuencia === 'anual'
    ? createAnnualQuarterlyRows(series, convertPrice, latestReportedYear)
    : createSubannualQuarterlyRows(series, convertPrice)
  return rows.find((row) =>
    row.periodo === targetQuarter
    && row.esProyeccion
    && !row.noOficialEsAncla
    && Number.isFinite(row.noOficial),
  ) ?? null
}

function PriceChartTooltip({ active, payload, label, exchangeRate }) {
  if (!active || !payload?.length) return null
  const point = payload[0].payload
  const values = new Map(payload.map((item) => [item.dataKey, item.value]))
  const historical = values.get('historico')
  const prediction = values.get('noOficial')
  const lower = values.get('inferior')
  const upper = values.get('superior')
  return (
    <div className="price-chart-tooltip">
      <strong>{label}</strong>
      {Number.isFinite(historical) && <span>Histórico reportado: {formatPricePerKg(historical, exchangeRate)}</span>}
      {Number.isFinite(prediction) && !point.noOficialEsAncla && (
        <span>{point.esProyeccion ? 'Proyección trimestral (No oficial)' : 'Interpolación trimestral (No oficial)'}: {formatPricePerKg(prediction, exchangeRate)}</span>
      )}
      {Number.isFinite(lower) && Number.isFinite(upper) && (
        <span>Intervalo estimado 95%: {formatPricePerKg(lower, exchangeRate)} – {formatPricePerKg(upper, exchangeRate)}</span>
      )}
      {Number.isFinite(point.originalHistorico) && (
        <small>FAOSTAT reporta originalmente {point.originalHistorico.toFixed(2)} USD/tonelada al productor.</small>
      )}
    </div>
  )
}

function formatSourceDate(timestamp) {
  if (!timestamp || Number.isNaN(Date.parse(timestamp))) return unavailableMessage
  return new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(timestamp))
}

const normalizeText = (value) => value
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLocaleLowerCase('es')

const distanceKm = ([lat1, lng1], [lat2, lng2]) => {
  const radians = (degrees) => (degrees * Math.PI) / 180
  const latitudeDelta = radians(lat2 - lat1)
  const longitudeDelta = radians(lng2 - lng1)
  const haversine = Math.min(1, Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(lat1)) * Math.cos(radians(lat2)) *
    Math.sin(longitudeDelta / 2) ** 2)
  return 6371 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))
}

function getPriceLocationReference(location) {
  const latitude = Number(location?.latitude)
  const longitude = Number(location?.longitude)
  const label = normalizeText(String(location?.label ?? ''))
  const localReferences = [
    { name: 'colima', coordinates: [19.2433, -103.7250] },
    { name: 'tecoman', coordinates: [18.9125, -103.8753] },
    { name: 'manzanillo', coordinates: [19.0522, -104.3158] },
  ]
  const nearColima = Number.isFinite(latitude) && Number.isFinite(longitude)
    && localReferences.some(({ coordinates }) => distanceKm([latitude, longitude], coordinates) <= 70)
  const namedColima = localReferences.some(({ name }) => label.includes(name))
  if (location?.selectedRegion === 'Colima' || nearColima || namedColima) {
    return {
      region: 'México',
      country: 'Mexico',
      description: 'México · precio nacional al productor; no es municipal.',
    }
  }
  if (latitude >= -60 && latitude <= 84 && longitude >= -180 && longitude <= -30) {
    return {
      region: 'América',
      country: regionalAverageSeries,
      description: 'América · promedio simple regional; el país no se resuelve solo con coordenadas.',
    }
  }
  return {
    region: 'Sin cobertura',
    country: '',
    description: 'Sin cobertura FAOSTAT para esta ubicación; no se asigna un país.',
  }
}

const formatDuration = (seconds) => {
  const minutes = Math.max(1, Math.round(seconds / 60))
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  return hours ? `${hours} h ${remainingMinutes} min` : `${minutes} min`
}

const formatRouteMoney = (price) => {
  if (!price || !Number.isFinite(price.amount) || !price.currency) return 'Tarifa no disponible'
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: price.currency,
    minimumFractionDigits: 2,
  }).format(price.amount)
}

const formatRouteQueryTime = (date) => {
  if (!date || Number.isNaN(new Date(date).getTime())) return 'hora no disponible'
  return new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(date))
}

const googleMapsDirectionsUrl = (origin, destination) => {
  const params = new URLSearchParams({
    api: '1',
    origin: `${origin[0]},${origin[1]}`,
    destination: `${destination[0]},${destination[1]}`,
    travelmode: 'driving',
  })
  return `https://www.google.com/maps/dir/?${params}`
}

const wazeDestinationUrl = (destination) =>
  `https://waze.com/ul?ll=${encodeURIComponent(`${destination[0]},${destination[1]}`)}&navigate=yes`

const buyerIcon = (color = '#1f5f3a') => L.divIcon({
  className: 'buyer-marker',
  html: `<div style="background:${color}"><span>$</span></div>`,
  iconSize: [42, 42],
  iconAnchor: [21, 42],
  popupAnchor: [0, -38],
})

const mappedMarketIcon = () => L.divIcon({
  className: 'market-marker',
  html: '<div><span>M</span></div>',
  iconSize: [38, 38],
  iconAnchor: [19, 38],
  popupAnchor: [0, -34],
})

const referencePointIcon = () => L.divIcon({
  className: 'reference-marker',
  html: '<div><span>R</span></div>',
  iconSize: [38, 38],
  iconAnchor: [19, 38],
  popupAnchor: [0, -34],
})

function MapFitBuyers({ buyers, locations = [], fallbackCenter, fallbackZoom, refreshKey, focusPoint }) {
  const map = useMap()
  const lastViewKey = useRef('')
  useEffect(() => {
    const mapLocations = [...buyers, ...locations].filter(isValidMapLocation)
    const validFallbackCenter = isValidMapPoint(fallbackCenter) ? fallbackCenter : DEFAULT_MAP_CENTER
    const validFallbackZoom = Number.isFinite(fallbackZoom)
      ? Math.max(MIN_MAP_ZOOM, Math.min(fallbackZoom, MAX_MAP_ZOOM))
      : DEFAULT_MAP_ZOOM
    const validFocusPoint = isValidMapPoint(focusPoint) ? focusPoint : null
    const viewKey = JSON.stringify({
      points: mapLocations.map(({ lat, lng }) => [lat, lng]),
      center: validFallbackCenter,
      zoom: validFallbackZoom,
      refreshKey,
      focusPoint: validFocusPoint,
    })
    if (lastViewKey.current === viewKey) return undefined

    let fitFrame
    const resizeFrame = window.requestAnimationFrame(() => {
      map.invalidateSize()
      fitFrame = window.requestAnimationFrame(() => {
        lastViewKey.current = viewKey
        if (mapLocations.length === 1 && !validFocusPoint) {
          map.flyTo([mapLocations[0].lat, mapLocations[0].lng], Math.min(validFallbackZoom + 3, 10), { duration: 0.8 })
          return
        }
        if (mapLocations.length > 1) {
          const points = mapLocations.map(({ lat, lng }) => [lat, lng])
          if (validFocusPoint) points.push(validFocusPoint)
          const bounds = L.latLngBounds(points)
          map.flyToBounds(bounds, { padding: [36, 36], maxZoom: 9, duration: 0.8 })
          return
        }
        if (validFocusPoint && mapLocations.length === 1) {
          const bounds = L.latLngBounds([validFocusPoint, [mapLocations[0].lat, mapLocations[0].lng]])
          map.flyToBounds(bounds, { padding: [36, 36], maxZoom: 9, duration: 0.8 })
          return
        }
        if (validFocusPoint) {
          map.flyTo(validFocusPoint, validFallbackZoom, { duration: 0.8 })
          return
        }
        map.flyTo(validFallbackCenter, validFallbackZoom, { duration: 0.8 })
      })
    })
    return () => {
      window.cancelAnimationFrame(resizeFrame)
      if (fitFrame) window.cancelAnimationFrame(fitFrame)
    }
  }, [map, buyers, locations, fallbackCenter, fallbackZoom, refreshKey, focusPoint])
  return null
}

function FitRouteBounds({ route }) {
  const map = useMap()
  useEffect(() => {
    const points = [route?.origin, route?.destination, ...(route?.coordinates ?? [])]
    if (points.length < 2 || !points.every(isValidMapPoint)) return
    map.fitBounds(L.latLngBounds(points), {
      padding: [48, 48],
      maxZoom: 13,
    })
  }, [map, route])
  return null
}

function MapClickHandler({ enabled, onSelect }) {
  useMapEvents({
    click(event) {
      if (enabled) onSelect(event.latlng.lat, event.latlng.lng)
    },
  })
  return null
}

const parcelIcon = L.divIcon({
  className: 'parcel-marker',
  html: '<div><span>●</span></div>',
  iconSize: [46, 46],
  iconAnchor: [23, 46],
  popupAnchor: [0, -42],
})

const tollIcon = L.divIcon({
  className: 'toll-marker',
  html: '<div><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M5 21V8l7-5 7 5v13M5 8h14M9 11v2m6-2v2M9 21v-4h6v4"/></svg></div>',
  iconSize: [36, 36],
  iconAnchor: [18, 18],
  popupAnchor: [0, -16],
})

function Metric({ icon: Icon, label, value, unit }) {
  return (
    <div className="metric-card">
      <div className="metric-icon"><Icon size={18} /></div>
      <div>
        <span>{label}</span>
        <strong>
          {Number.isFinite(value) ? value : 'Dato no disponible'}
          {Number.isFinite(value) && <small>{unit}</small>}
        </strong>
      </div>
    </div>
  )
}

function weatherIcon(code, condition) {
  const normalizedCondition = normalizeText(condition ?? '')
  if (/tormenta|electrica|rayo/.test(normalizedCondition)) return CloudLightning
  if (/llovizna/.test(normalizedCondition)) return CloudDrizzle
  if (/lluvia|lluvioso|chubasco/.test(normalizedCondition)) return CloudRain
  if (/niebla|neblina|bruma/.test(normalizedCondition)) return CloudFog
  if (/nieve|nevando/.test(normalizedCondition)) return CloudSnow
  if (/nublado|cubierto/.test(normalizedCondition) &&
      !/parcialmente|algo nublado/.test(normalizedCondition)) return Cloud
  if (/parcialmente|mayormente despejado/.test(normalizedCondition)) return CloudSun
  if (/despejado|soleado/.test(normalizedCondition)) return Sun

  const numericCode = Number(code)
  if (code !== null && code !== undefined && code !== '' && Number.isFinite(numericCode)) {
    if (numericCode === 0) return Sun
    if ([1, 2].includes(numericCode)) return CloudSun
    if (numericCode === 3) return Cloud
    if ([45, 48].includes(numericCode)) return CloudFog
    if ([51, 53, 55, 56, 57].includes(numericCode)) return CloudDrizzle
    if ([61, 63, 65, 66, 67, 80, 81, 82].includes(numericCode)) return CloudRain
    if ([71, 73, 75, 77, 85, 86].includes(numericCode)) return CloudSnow
    if ([95, 96, 99].includes(numericCode)) return CloudLightning
    return null
  }

  return null
}

function WeatherIcon({ code, condition, size = 20, ...props }) {
  const Icon = weatherIcon(code, condition)
  return Icon ? createElement(Icon, { size, ...props }) : null
}

function BuyerDetails({ buyer, crop, exchangeRate, faostatSimulation }) {
  const cropReference = referenceCatalog.crops[crop]
  const simulationIsReady = faostatSimulation?.status === 'ready'
  const priceText = buyer.isDirectoryMarket
    ? 'Cotización mayorista no disponible en este directorio.'
    : simulationIsReady
      ? formatSimulationPrice(faostatSimulation.mean, exchangeRate)
      : faostatSimulation?.status === 'insufficient'
        ? 'Sin cinco datos anuales; no se calcula un precio simulado.'
        : 'Sin serie FAOSTAT para esta referencia; no se calcula un precio.'
  const minimumOrder = buyer.minimumOrder ??
    `Referencia orientativa · No oficial: ${cropReference?.minimumOrderKg ?? 'no definido'} kg. El mínimo real depende de cada comprador/central.`
  const deliveryTerms = buyer.deliveryTerms ?? referenceCatalog.deliveryTermsReference
  return (
    <>
      <div className="buyer-detail-price">
        <span>{buyer.isDirectoryMarket
          ? 'Precio mayorista en Central de Abasto / Terminal · no disponible'
          : simulationIsReady
            ? 'Precio al productor · FAOSTAT · Simulación estadística basada en 5 años (No oficial)'
            : 'Precio al productor · FAOSTAT · simulación no disponible'}</span>
        <strong>{priceText}</strong>
      </div>
      {faostatSimulation?.status && (
        <div className="buyer-detail-row">
          <Activity size={17} />
          <span>
            <b>{simulationIsReady
              ? 'Ventana 5 años FAOSTAT · Simulación estadística · No oficial'
              : 'FAOSTAT · base insuficiente para simular'}</b>
            {simulationIsReady ? (
              <>
            <span>Media anual (últimos 5 datos disponibles): {formatSimulationPrice(faostatSimulation.mean, exchangeRate)}.</span>
            <span>Dispersión descriptiva ±1 desviación estándar: {formatSimulationPrice(faostatSimulation.lower, exchangeRate)}–{formatSimulationPrice(faostatSimulation.upper, exchangeRate)}.</span>
            <span>Último dato base ({faostatSimulation.latest.year}): {formatSimulationPrice(faostatSimulation.latest.usdPerKg, exchangeRate)}.</span>
            <span>Años usados: {faostatSimulation.window.map(({ year }) => year).join(', ')}. Serie anual; no se aplica ajuste estacional ni se interpreta como pronóstico.</span>
            {faostatSimulation.fallbackLabel && <span>{faostatSimulation.fallbackLabel}</span>}
            {faostatSimulation.series.metodo_agregacion && <span>{faostatSimulation.series.metodo_agregacion}</span>}
            <details>
              <summary>Método y límites</summary>
              <small>
                Media aritmética de los cinco últimos años disponibles; rango descriptivo de media ±1 desviación estándar muestral
                (n=5), no intervalo de confianza. No es un precio en tiempo real, cotización ni oferta de compra.
                Fuente: {faostatSimulation.series.fuente} · {faostatSimulation.series.detalle_region}.
              </small>
            </details>
              </>
            ) : faostatSimulation.status === 'insufficient' ? (
              <>
            <span>Se encontraron {faostatSimulation.window.length} datos anuales; se requieren 5 para la simulación.</span>
            {faostatSimulation.latest && (
              <span>Último dato base ({faostatSimulation.latest.year}): {formatSimulationPrice(faostatSimulation.latest.usdPerKg, exchangeRate)}.</span>
            )}
            {faostatSimulation.fallbackLabel && <span>{faostatSimulation.fallbackLabel}</span>}
              </>
            ) : (
              <span>No existe una serie anual FAOSTAT utilizable para este cultivo; no se usa el precio fijo del catálogo como sustituto.</span>
            )}
          </span>
        </div>
      )}
      <div className="buyer-detail-row">
        <Database size={17} />
        <span><b>Presentación comercial</b>
          Referencia orientativa · No oficial: {cropReference?.commercialPresentation ?? 'No especificada'}.
        </span>
      </div>
      <div className="buyer-detail-row">
        <CloudSun size={18} />
        <span><b>Clima local</b>{buyer.localClimate ?? 'Consulta el clima de Open-Meteo para la región seleccionada'}</span>
      </div>
      <div className="buyer-detail-row">
        <Users size={17} />
        <span><b>Compra mínima y condiciones</b>
          {minimumOrder}
          <span>{deliveryTerms}</span>
        </span>
      </div>
      <p className="buyer-reference">
        {buyer.isDirectoryMarket
          ? <>{buyer.assortmentNote} Coordenadas aproximadas. Fuente de referencia: <a href={buyer.source.url} target="_blank" rel="noreferrer">{buyer.source.name}</a>.</>
          : buyer.isReferencePoint
          ? referenceOnlyMessage
          : buyer.isMappedPlace
          ? <>Ubicación mapeada por <a href={buyer.source.url} target="_blank" rel="noreferrer">OpenStreetMap</a>; no confirma comprador, producto comprado ni condiciones. Licencia ODbL · consulta {formatSourceDate(buyer.updatedAt)}.</>
          : <>Fuente declarada: <a href={buyer.source.url} target="_blank" rel="noreferrer">{buyer.source.name}</a>
            {' · '}licencia {buyer.source.license}
            {' · '}actualización {formatSourceDate(buyer.updatedAt)}</>}
      </p>
    </>
  )
}

export default function App() {
  const [crop, setCrop] = useState('Zanahoria')
  const [region, setRegion] = useState('AMERICA')
  const [cropSearch, setCropSearch] = useState('')
  const [cropFilter, setCropFilter] = useState('todos')
  const [markParcel, setMarkParcel] = useState(false)
  const [parcelPoint, setParcelPoint] = useState(null)
  const [originType, setOriginType] = useState(null)
  const [locationOverride, setLocationOverride] = useState(null)
  const [locationStatus, setLocationStatus] = useState('')
  const [activeTab, setActiveTab] = useState('observatorio')
  const [selectedBuyer, setSelectedBuyer] = useState(null)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [mobileSection, setMobileSection] = useState('clima')
  const [showAllCrops, setShowAllCrops] = useState(false)
  const [cropsCollapsed, setCropsCollapsed] = useState(false)
  const [comparisonMunicipality, setComparisonMunicipality] = useState('colima')
  const [comparisonYear, setComparisonYear] = useState(null)
  const [observatorioData, setObservatorioData] = useState(null)
  const [routeResult, setRouteResult] = useState(null)
  const [selectedRouteId, setSelectedRouteId] = useState('')
  const [routeLoading, setRouteLoading] = useState(false)
  const [routeError, setRouteError] = useState('')
  const [routePanelOpen, setRoutePanelOpen] = useState(false)
  const [vehicleType, setVehicleType] = useState('2AxlesAuto')
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches,
  )
  const routeAbortController = useRef(null)
  const routeRequestId = useRef(0)
  const market = useMarketPricesAPI()
  const exchange = useReferenceExchange()
  const cropRequirements = useCropRequirements()

  useEffect(() => {
    const query = window.matchMedia('(max-width: 767px)')
    const update = () => setIsMobile(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    if (!mobileOpen && !selectedBuyer) return undefined
    const handleKeyDown = (event) => {
      if (event.key !== 'Escape') return
      setMobileOpen(false)
      setSelectedBuyer(null)
      routeRequestId.current += 1
      routeAbortController.current?.abort()
      routeAbortController.current = null
      setRouteResult(null)
      setSelectedRouteId('')
      setRouteLoading(false)
      setRouteError('')
      setRoutePanelOpen(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [mobileOpen, selectedBuyer])

  useEffect(() => () => routeAbortController.current?.abort(), [])

  useEffect(() => {
    let active = true
    fetch('/data/observatorio.json')
      .then((response) => response.ok ? response.json() : null)
      .then((payload) => { if (active) setObservatorioData(payload) })
      .catch(() => { if (active) setObservatorioData(null) })
    return () => { active = false }
  }, [])

  const regionData = locationOverride ?? regions[region]
  const candidateMapCenter = locationOverride?.mapCenter ?? regionData?.mapCenter
  const mapCenter = isValidMapPoint(candidateMapCenter) ? candidateMapCenter : DEFAULT_MAP_CENTER
  const candidateMapZoom = locationOverride?.zoom ?? regionData?.zoom
  const mapZoom = Number.isFinite(candidateMapZoom)
    ? Math.max(MIN_MAP_ZOOM, Math.min(candidateMapZoom, MAX_MAP_ZOOM))
    : DEFAULT_MAP_ZOOM
  const municipalityLocations = {
    colima: { name: 'Colima', latitude: 19.2433, longitude: -103.7250, mapCenter: [19.2433, -103.7250], zoom: 9 },
    tecoman: { name: 'Tecomán', latitude: 18.9125, longitude: -103.8753, mapCenter: [18.9125, -103.8753], zoom: 9 },
    manzanillo: { name: 'Manzanillo', latitude: 19.0522, longitude: -104.3158, mapCenter: [19.0522, -104.3158], zoom: 9 },
  }
  const comparisonRecords = observatorioData?.comparativa_interanual
    ?.filter((record) => record.municipio === comparisonMunicipality) ?? []
  const comparisonYears = [...new Set(comparisonRecords.map((record) => record.anio))]
    .sort((a, b) => b - a)
  useEffect(() => {
    if (comparisonYears.length && (comparisonYear === null || !comparisonYears.includes(comparisonYear))) {
      setComparisonYear(comparisonYears[0])
    }
  }, [comparisonYear, observatorioData, comparisonMunicipality])
  const comparisonRecord = comparisonRecords.find((record) => record.anio === comparisonYear) ?? null
  const selectedLocation = {
    latitude: locationOverride?.latitude ?? regionData.latitude,
    longitude: locationOverride?.longitude ?? regionData.longitude,
  }
  const priceLocationReference = getPriceLocationReference({
    ...selectedLocation,
    label: locationOverride?.city ?? regionData.city,
    selectedRegion: region,
  })
  const priceRegion = priceLocationReference.region
  const availablePriceCountries = [...new Set(
    (observatorioData?.precios_cultivos?.series ?? [])
      .filter((series) => series.cultivo === crop && series.region === priceRegion)
      .map((series) => series.detalle_region)
      .filter(Boolean),
  )].sort((left, right) => {
    if (left === regionalAverageSeries) return -1
    if (right === regionalAverageSeries) return 1
    return left.localeCompare(right)
  })
  const priceCountry = availablePriceCountries.includes(priceLocationReference.country)
    ? priceLocationReference.country
    : availablePriceCountries[0] ?? ''
  const buyerPriceReference = selectedBuyer
    ? getPriceLocationReference({
        latitude: selectedBuyer.lat,
        longitude: selectedBuyer.lng,
        label: selectedBuyer.city,
        selectedRegion: selectedBuyer.state === 'Colima' ? 'Colima' : undefined,
      })
    : null
  const buyerFaostatSimulation = selectedBuyer
    ? createFaostatPriceSimulation(
        observatorioData,
        crop,
        selectedBuyer.country || buyerPriceReference?.country || priceCountry,
      )
    : null
  const climateRequest = useClimateOutlook(selectedLocation)
  const mappedMarketsRequest = useMappedMarkets(selectedLocation)
  const forecast = climateRequest.outlook
  const currentWeather = forecast?.current ?? null
  const currentWeatherLoading = !forecast?.sources?.current && climateRequest.loading
  const liveAnnualComparison = forecast?.historical?.annualComparison ?? []
  const cropSuitability = (name) => {
    const apiRequirements = cropRequirements.data?.crops[name]
    const result = calculateClimateSuitability(
      apiRequirements ?? referenceCatalog.crops[name]?.requirements,
      currentWeather,
      forecast?.historical?.monthly,
    )
    return result
      ? {
          ...result,
          source: apiRequirements ? cropRequirements.data.source.name : 'Catálogo local orientativo',
        }
      : null
  }
  const currentWeatherError = forecast?.sources?.current?.error || climateRequest.error
  const hasTemperatureSeries = forecast?.chart?.some((month) =>
    Number.isFinite(month.historico) || Number.isFinite(month['predicción']),
  )
  const localReferencePoints = useMemo(() => {
    const cropGroup = crops.find((item) => item.name === crop)?.type
    const referencePoints = referenceCatalog.referencePoints
      .filter((point) => region === 'AMERICA' || point.regionKeys.includes(region))
      .map((point) => ({
        ...point,
        name: `Punto regional de referencia · ${point.city}`,
        category: 'Referencia geográfica orientativa; centro de compra no verificado',
        crops: [crop],
        prices: {},
        isReferencePoint: true,
      }))
    const marketPoints = referenceCatalog.marketCenters
      .filter((point) =>
        point.cropGroups.includes(cropGroup)
        && (region === 'AMERICA' || point.regionKeys.includes(region)),
      )
      .map((point) => ({
        ...point,
        category: 'Directorio referencial de central mayorista; existencia del cultivo no confirmada',
        crops: [crop],
        prices: {},
        source: {
          name: point.source,
          url: point.sourceUrl,
          license: 'Consulte términos de la fuente; el registro no confirma inventario ni relación comercial.',
        },
        isDirectoryMarket: true,
      }))
    return [...referencePoints, ...marketPoints]
  }, [crop, region])
  const visibleBuyers = useMemo(() => {
    const cropBuyers = market.buyers.filter((buyer) => buyer.crops.includes(crop))
    if (!parcelPoint) {
      const country = regionData.marketCountry ?? region
      const countries = Array.isArray(country) ? country : [country]
      const state = regionData.marketState ?? (region === 'Colima' ? 'Colima' : '')
      const regionBuyers = cropBuyers.filter((buyer) => region === 'AMERICA'
        ? buyer.lng >= -180 && buyer.lng <= -30 && buyer.lat >= -60 && buyer.lat <= 84
        : state ? buyer.state === state : countries.includes(buyer.country))
      return [...regionBuyers, ...localReferencePoints]
    }

    const nearestBuyers = [...cropBuyers, ...localReferencePoints]
      .map((buyer) => ({ buyer, distance: distanceKm(parcelPoint, [buyer.lat, buyer.lng]) }))
      .sort((a, b) => a.distance - b.distance)
    const selected = new Set(nearestBuyers
      .filter(({ distance }) => distance <= 120)
      .slice(0, 8)
      .map(({ buyer }) => buyer))
    for (const { buyer } of nearestBuyers) {
      if (selected.size >= 4) break
      selected.add(buyer)
    }
    return nearestBuyers
      .filter(({ buyer }) => selected.has(buyer))
      .map(({ buyer }) => buyer)
  }, [crop, localReferencePoints, market.buyers, parcelPoint, region, regionData])

  const normalizedSearch = normalizeText(cropSearch.trim())
  const matchingCrops = crops.filter((item) =>
    (cropFilter === 'todos' || item.type === cropFilter) &&
    normalizeText(item.name).includes(normalizedSearch),
  )
  const filteredCrops = showAllCrops ? matchingCrops : matchingCrops.slice(0, 6)
  const routeOptions = routeResult?.routes ?? []
  const activeRoute = routeOptions.find((item) => item.id === selectedRouteId) ?? routeOptions[0] ?? null

  const invalidateRoute = (closePanel = true) => {
    routeRequestId.current += 1
    routeAbortController.current?.abort()
    routeAbortController.current = null
    setRouteResult(null)
    setSelectedRouteId('')
    setRouteLoading(false)
    setRouteError('')
    if (closePanel) setRoutePanelOpen(false)
  }

  const calculateRoutes = async (origin = parcelPoint, buyer = selectedBuyer, selectedVehicle = vehicleType) => {
    if (!origin || !buyer) return
    routeAbortController.current?.abort()
    const requestId = ++routeRequestId.current
    const controller = new AbortController()
    routeAbortController.current = controller
    setRouteResult(null)
    setSelectedRouteId('')
    setRouteError('')
    setRouteLoading(true)
    setRoutePanelOpen(true)
    try {
      const result = await getRouteAlternatives(origin, [buyer.lat, buyer.lng], {
        vehicleType: selectedVehicle,
        signal: controller.signal,
      })
      if (requestId === routeRequestId.current) {
        setRouteResult(result)
        setSelectedRouteId(result.routes[0]?.id ?? '')
      }
    } catch (error) {
      if (error.name !== 'AbortError' && requestId === routeRequestId.current) {
        setRouteError(`No se pudo calcular la ruta: ${error.message}`)
      }
    } finally {
      if (requestId === routeRequestId.current) {
        routeAbortController.current = null
        setRouteLoading(false)
      }
    }
  }

  const openRoutePanel = () => {
    setRouteError('')
    setRoutePanelOpen(true)
    if (parcelPoint) calculateRoutes()
  }

  const changeVehicleType = (nextVehicleType) => {
    setVehicleType(nextVehicleType)
    if (parcelPoint && selectedBuyer && routePanelOpen) {
      calculateRoutes(parcelPoint, selectedBuyer, nextVehicleType)
    }
  }

  const selectBuyer = (buyer) => {
    invalidateRoute()
    setSelectedBuyer(buyer)
  }

  const selectCrop = (name) => {
    invalidateRoute()
    setCrop(name)
    setSelectedBuyer(null)
    setMobileOpen(false)
    if (isMobile) setMobileSection('map')
  }

  const selectTab = (tab) => {
    invalidateRoute()
    setActiveTab(tab)
    setMobileOpen(false)
    setSelectedBuyer(null)
  }

  const clearCropFilters = () => {
    setCropSearch('')
    setCropFilter('todos')
    setShowAllCrops(false)
  }

  const setPointAndWeather = (lat, lng, source = 'parcel') => {
    if (!isValidMapPoint([lat, lng])) {
      setLocationStatus('Coordenadas inválidas; el mapa conserva su centro actual.')
      return
    }
    invalidateRoute(false)
    setParcelPoint([lat, lng])
    setOriginType(source)
    setLocationOverride({
      city: `Parcela ${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      latitude: lat,
      longitude: lng,
      mapCenter: [lat, lng],
      zoom: 12,
    })
    setRegion('AMERICA')
    setLocationStatus(source === 'gps' ? 'Ubicación actual detectada' : 'Parcela marcada')
    setMarkParcel(false)
    setRoutePanelOpen(Boolean(selectedBuyer))
    if (selectedBuyer) calculateRoutes([lat, lng], selectedBuyer)
  }

  const markRouteOrigin = () => {
    setRouteError('')
    setRoutePanelOpen(false)
    setMarkParcel(true)
    setMobileSection('map')
  }

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      const message = 'Geolocalización no disponible en este navegador.'
      setLocationStatus(message)
      if (selectedBuyer) {
        setRouteError(message)
        setRoutePanelOpen(true)
      }
      return
    }
    setLocationStatus('Detectando ubicación...')
    navigator.geolocation.getCurrentPosition(
      (position) => setPointAndWeather(position.coords.latitude, position.coords.longitude, 'gps'),
      () => {
        const message = 'No se pudo obtener tu ubicación. Revisa el permiso de ubicación del navegador.'
        setLocationStatus(message)
        if (selectedBuyer) {
          setRouteError(message)
          setRoutePanelOpen(true)
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 300000 },
    )
  }

  return (
    <div className="app-shell grid min-h-screen lg:grid-cols-2">
      <aside className={`sidebar ${mobileOpen ? 'open' : ''} ${mobileSection === 'clima' ? 'mobile-shown' : ''}`}>
        <div className="brand">
          <div className="brand-mark"><Leaf size={21} /></div>
          <div>
            <strong>Observatorio</strong>
            <span>Climático & Mercado</span>
          </div>
          <button className="close-sidebar" aria-label="Cerrar menú" onClick={() => setMobileOpen(false)}><X size={20} /></button>
        </div>

        <nav className="main-nav">
          <button className={activeTab === 'observatorio' ? 'active' : ''} onClick={() => selectTab('observatorio')}>
            <MapPin size={18} /> Observatorio
          </button>
          <button className={activeTab === 'fuentes' ? 'active' : ''} onClick={() => selectTab('fuentes')}>
            <Database size={18} /> Fuentes y API
          </button>
        </nav>
          <section className="sidebar-live-panel" aria-label="Estado rápido y navegación">
            <div className="sidebar-system-status">
              <span><i /> Precios al productor: FAOSTAT</span>
              <span><i /> Ubicaciones: directorio referencial</span>
              <span><i /> Clima: Open-Meteo</span>
            </div>
            <div className="sidebar-shortcuts" aria-label="Atajos rápidos">
              <button type="button" onClick={() => setMobileSection('clima')}>
                <Activity size={14} /> Pronóstico / Histórico
              </button>
              <button type="button" onClick={() => setMobileSection('crops')}>
                <Leaf size={14} /> Comparativa cultivos
              </button>
              <button type="button" onClick={() => selectTab('fuentes')}>
                <Database size={14} /> Fuentes / Calidad
              </button>
            </div>
          </section>

        {activeTab === 'observatorio' && (
          <div className="sidebar-content">
            <label className="field-label">Visualizar producto</label>
            <div className="crop-search">
              <Search size={14} />
              <input
                value={cropSearch}
                onChange={(event) => setCropSearch(event.target.value)}
                placeholder="Buscar cultivo..."
                aria-label="Buscar cultivo"
              />
            </div>
            <div className="crop-tabs">
              {[
                { label: 'Todos', value: 'todos' },
                { label: 'Verduras', value: 'verdura' },
                { label: 'Frutas', value: 'fruta' },
              ].map((tab) => (
                <button key={tab.value} className={cropFilter === tab.value ? 'active' : ''} onClick={() => setCropFilter(tab.value)}>
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="crop-result-count" aria-live="polite">
              {matchingCrops.length} {matchingCrops.length === 1 ? 'cultivo coincide' : 'cultivos coinciden'}
            </div>
            <div className="crop-select grid grid-cols-2 gap-2 overflow-x-hidden">
              {filteredCrops.map((item) => {
                const series = findCropPriceSeries(
                  observatorioData,
                  item.name,
                  priceRegion,
                  priceLocationReference.country,
                )
                const estimate = createQuarterPriceEstimate(series, CURRENT_PRICE_QUARTER)
                return (
                  <button
                    key={item.name}
                    className={crop === item.name ? 'selected' : ''}
                    onClick={() => selectCrop(item.name)}
                    aria-pressed={crop === item.name}
                  >
                    <span>{cropIcons[item.name]}</span>
                    <span className="crop-option-label">
                      <strong>{item.name}</strong>
                      <small>
                        {estimate
                          ? `No oficial · ${CURRENT_PRICE_QUARTER} · ${formatPricePerKg(
                            estimate.noOficial,
                            exchange.rate?.mxnToUsd,
                          )}`
                          : `Estimación ${CURRENT_PRICE_QUARTER} no disponible`}
                      </small>
                    </span>
                  </button>
                )
              })}
            </div>
            {matchingCrops.length === 0 && (
              <div className="crop-empty">
                <span>No hay cultivos que coincidan con esos filtros.</span>
                <button onClick={clearCropFilters}>Limpiar filtros</button>
              </div>
            )}
            {matchingCrops.length > 6 && (
              <button className="crop-more" onClick={() => setShowAllCrops((value) => !value)}>
                {showAllCrops ? 'Mostrar menos' : `Ver ${matchingCrops.length - 6} cultivos más`}
              </button>
            )}

            <label className="field-label">País / Región</label>
            <div className="select-wrap">
              <Search size={16} />
              <select value={region} onChange={(event) => {
                invalidateRoute()
                setRegion(event.target.value)
                setLocationOverride(null)
                setParcelPoint(null)
                setOriginType(null)
                setSelectedBuyer(null)
                setLocationStatus('')
                setMarkParcel(false)
              }}>
                {Object.entries(regions).map(([key, item]) => (
                  <option key={key} value={key}>{item.label}</option>
                ))}
              </select>
            </div>

            <div className="municipality-switcher" aria-label="Selector rápido de municipio">
              <span>Comparativa rápida</span>
              <div>
                {Object.entries(municipalityLocations).map(([key, item]) => (
                  <button
                    key={key}
                    type="button"
                    className={comparisonMunicipality === key ? 'active' : ''}
                    aria-pressed={comparisonMunicipality === key}
                    onClick={() => {
                      invalidateRoute()
                      setComparisonMunicipality(key)
                      setLocationOverride(item)
                      setParcelPoint(null)
                      setSelectedBuyer(null)
                      setLocationStatus(`${item.name}: ubicación seleccionada`)
                    }}
                  >
                    {item.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="weather-heading">
              <div>
                <span>Clima ahora</span>
                <strong>{regionData.city}</strong>
              </div>
              <span className={`live-badge ${forecast?.sources?.current?.status === 'connected' ? '' : 'demo'}`}>
                <i /> {forecast?.sources?.current?.status === 'cache'
                  ? 'Caché local'
                  : forecast?.sources?.current?.connected
                    ? 'API conectada'
                    : currentWeatherLoading ? 'Consultando clima' : 'No disponible'}
              </span>
            </div>

            <div className="location-actions">
              <button className="min-h-[44px]" onClick={useCurrentLocation}><LocateFixed size={15} /> Usar mi ubicación</button>
              <button className={`min-h-[44px] ${markParcel ? 'active' : ''}`} onClick={() => setMarkParcel((value) => !value)}>
                <MapPinned size={15} /> {markParcel ? 'Clic en el mapa' : 'Marcar parcela'}
              </button>
            </div>
            {locationStatus && <small className="location-status">{locationStatus}</small>}

            {currentWeather ? (
              <div className="weather-primary">
                <WeatherIcon
                  code={currentWeather.weatherCode}
                  condition={currentWeather.condition}
                  size={48}
                  strokeWidth={1.5}
                />
                <div>
                  <strong>{Number.isFinite(currentWeather.temperature)
                    ? `${currentWeather.temperature}°`
                    : 'Dato no disponible'}</strong>
                  <span>{currentWeather.condition ?? 'Condición no disponible'}</span>
                </div>
              </div>
            ) : (
              <p className="weather-unavailable" role="status">
                {currentWeatherLoading ? 'Consultando Open-Meteo…' : unavailableMessage}
                {currentWeatherError && <span>{currentWeatherError}</span>}
              </p>
            )}

            <div className="metrics-grid">
              <Metric icon={Droplets} label="Humedad" value={currentWeather?.humidity} unit="%" />
              <Metric icon={CloudRain} label="Lluvia hoy" value={currentWeather?.precipitation} unit=" mm" />
              <Metric icon={Wind} label="Viento" value={currentWeather?.wind} unit=" km/h" />
              <Metric icon={ThermometerSun} label="Sensación" value={currentWeather?.feelsLike} unit="°C" />
            </div>
            <p className="climate-attribution">
              Lluvia hoy = acumulado diario de Open-Meteo (<code>precipitation_sum</code>); 0.0 mm es un valor válido.
              El histórico suma los acumulados diarios por mes y por año.
            </p>
            <p className="climate-attribution">
              Fuente: <a href="https://open-meteo.com/en/docs" target="_blank" rel="noreferrer">Open-Meteo Forecast API</a>
              {' · '}dato de modelo, no observación de estación
              {currentWeather?.observedAt && <> · actualización del modelo {currentWeather.observedAt}</>}
            </p>

            <div className="forecast-card">
              <div className="forecast-top">
                <div>
                  <span>Histórico y pronóstico rápido · 7 días</span>
                  <strong>{forecast?.range ?? (currentWeatherLoading ? 'Consultando Open-Meteo…' : unavailableMessage)}</strong>
                </div>
              </div>
              <div className="forecast-chart">
                {hasTemperatureSeries && (!isMobile || mobileSection === 'clima') ? (
                  <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 280, height: 78 }}>
                  <AreaChart data={forecast.chart}>
                    <defs>
                      <linearGradient id="history" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#87a887" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#87a887" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="prediction" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#173528" stopOpacity={0.18} />
                        <stop offset="95%" stopColor="#173528" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e7ede7" />
                    <XAxis dataKey="month" interval="preserveStartEnd" minTickGap={5} tick={{ fontSize: 9, fill: '#758076' }} axisLine={false} tickLine={false} />
                    <YAxis hide domain={['dataMin - 2', 'dataMax + 2']} />
                    <YAxis yAxisId="humidity" hide orientation="right" domain={[30, 100]} />
                    <ChartTooltip />
                    <Area type="monotone" dataKey="historico" stroke="#728b74" fill="url(#history)" strokeWidth={2} />
                    <Area type="monotone" dataKey="predicción" stroke="#173528" fill="url(#prediction)" strokeWidth={2} />
                    <Line yAxisId="humidity" type="monotone" dataKey="humedadHistorica" stroke="#347b83" strokeWidth={1.5} dot={false} />
                    <Line yAxisId="humidity" type="monotone" dataKey="humedadPronostico" stroke="#639ba1" strokeWidth={1.5} strokeDasharray="4 3" dot={false} />
                  </AreaChart>
                  </ResponsiveContainer>
                ) : <p className="forecast-empty">{unavailableMessage}</p>}
              </div>
              <p>
                Histórico de <a href="https://open-meteo.com/en/docs/historical-weather-api" target="_blank" rel="noreferrer">Open-Meteo Historical Weather API</a>
                {' · '}pronóstico rápido de 7 días de la misma API.
                {' '}Histórico mensual de reanálisis, no observación de estación. Pronóstico de área, sin corrección de sesgo.
                {' '}Open-Meteo gratuito: solo uso no comercial; datos <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>.
              </p>
              {forecast?.sources?.historical?.error && (
                <p className="climate-source-error" role="status">
                  Histórico no disponible: {forecast.sources.historical.error}
                </p>
              )}
            </div>
          </div>
        )}
      </aside>

      {mobileOpen && <button className="sidebar-backdrop" aria-label="Cerrar menú" onClick={() => setMobileOpen(false)} />}

      <main className="main-content">
        <header className="topbar">
          <button className="menu-button" onClick={() => {
            setMobileSection('clima')
            setMobileOpen(true)
          }}><Menu size={21} /></button>
          <div className="breadcrumb">
            <span>Observatorio</span>
            <ChevronRight size={14} />
            <strong>{activeTab === 'observatorio' ? 'Inteligencia agrícola' : 'Fuentes de datos'}</strong>
          </div>
          <div className="api-status">
            <span aria-live="polite">
              <i className="status-dot" />
              {market.error
                ? 'Error API del directorio · datos locales disponibles'
                : market.connected
                  ? 'Directorio de mercados conectado'
                  : market.isConfigured
                    ? 'Directorio local activo · API configurada sin datos'
                    : 'Directorio local activo · API opcional no configurada'}
            </span>
            <button
              aria-label={market.loading || climateRequest.loading || cropRequirements.loading || exchange.loading || mappedMarketsRequest.loading
                ? 'Consultando fuentes'
                : 'Actualizar fuentes y datos'}
              onClick={() => {
              market.refresh()
              climateRequest.refresh()
              cropRequirements.refresh()
              exchange.refresh()
              mappedMarketsRequest.refresh()
            }} disabled={market.loading || climateRequest.loading || cropRequirements.loading || exchange.loading || mappedMarketsRequest.loading}>
              <RefreshCw size={15} /> {market.loading || climateRequest.loading || cropRequirements.loading || exchange.loading || mappedMarketsRequest.loading ? 'Consultando' : 'Actualizar'}
            </button>
          </div>
        </header>

        {activeTab === 'observatorio' ? (
          <div className={`dashboard grid md:grid-cols-2 ${!isMobile && cropsCollapsed ? 'crops-collapsed' : ''}`}>
            <section className={`recommendations ${mobileSection !== 'crops' ? 'mobile-hidden' : ''}`}>
              <div className="section-heading">
                <div>
                  <span>CATÁLOGO DE PRODUCTOS</span>
                  <h1>Cultivos</h1>
                </div>
                <p>Estimación climática basada en rangos de referencia y datos Open-Meteo; no sustituye evaluación agronómica local.</p>
                {!isMobile && (
                  <button
                    className="collapse-crops-button"
                    aria-label="Minimizar catálogo de cultivos"
                    aria-controls="crop-catalog"
                    aria-expanded={!cropsCollapsed}
                    onClick={() => setCropsCollapsed(true)}
                  >
                    <ChevronLeft size={17} /> Minimizar
                  </button>
                )}
              </div>
              <section className="interannual-card" aria-label="Comparativa climática interanual">
                <div className="interannual-heading">
                  <div>
                    <span>COMPARATIVA INTERANUAL REAL</span>
                    <h2>{municipalityLocations[comparisonMunicipality]?.name ?? 'Municipio'}</h2>
                  </div>
                  <button type="button" onClick={() => selectTab('fuentes')}>
                    <Database size={14} /> Calidad y fuentes
                  </button>
                </div>
                {liveAnnualComparison.length > 0 ? (
                  <div className="live-five-year">
                    <span>ÚLTIMOS 5 AÑOS · ARCHIVE API</span>
                    <div className="live-five-year-grid">
                      {liveAnnualComparison.slice(-5).map((row) => (
                        <div key={row.year}>
                          <strong>{row.year}</strong>
                          <small>{row.monthsAvailable}/12 meses</small>
                          <span>Temp. media {row.temperatureMean === null ? '—' : `${row.temperatureMean.toFixed(1)} °C`}</span>
                          <span>Lluvia anual {row.precipitationTotal === null ? '—' : `${row.precipitationTotal.toFixed(1)} mm`}</span>
                          <span>{row.precipitationVariationPct === null
                            ? 'Sin variación previa'
                            : `${row.precipitationVariationPct >= 0 ? '+' : ''}${row.precipitationVariationPct.toFixed(1)}% precipitación`}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="interannual-warning">
                    Histórico de 5 años no disponible para estas coordenadas. Seleccione otra ubicación o consulte cuando Archive API tenga cobertura.
                  </p>
                )}
                <div className="year-switcher" aria-label="Seleccionar año de comparación">
                  {comparisonYears.map((year) => (
                    <button
                      key={year}
                      type="button"
                      className={comparisonYear === year ? 'active' : ''}
                      aria-pressed={comparisonYear === year}
                      onClick={() => setComparisonYear(year)}
                    >
                      {year}
                    </button>
                  ))}
                  {comparisonYears.length === 0 && <span className="interannual-unavailable">Año no disponible</span>}
                </div>
                {comparisonRecord ? (
                  <>
                    <div className="interannual-metrics">
                      <div>
                        <span>Tmax media</span>
                        <strong>{comparisonRecord.tmax_media_c.toFixed(1)} °C</strong>
                        <small>{comparisonRecord.variacion_tmax_pct === null
                          ? 'Sin promedio previo'
                          : `${comparisonRecord.variacion_tmax_pct >= 0 ? '+' : ''}${comparisonRecord.variacion_tmax_pct.toFixed(1)}% vs. histórico previo`}</small>
                      </div>
                      <div>
                        <span>Tmin media</span>
                        <strong>{comparisonRecord.tmin_media_c.toFixed(1)} °C</strong>
                        <small>{comparisonRecord.variacion_tmin_pct === null
                          ? 'Sin promedio previo'
                          : `${comparisonRecord.variacion_tmin_pct >= 0 ? '+' : ''}${comparisonRecord.variacion_tmin_pct.toFixed(1)}% vs. histórico previo`}</small>
                      </div>
                      <div>
                        <span>Precipitación</span>
                        <strong>{comparisonRecord.precip_anual_mm.toFixed(1)} mm</strong>
                        <small>{comparisonRecord.variacion_precip_pct === null
                          ? 'Sin promedio previo'
                          : `${comparisonRecord.variacion_precip_pct >= 0 ? '+' : ''}${comparisonRecord.variacion_precip_pct.toFixed(1)}% vs. histórico previo`}</small>
                      </div>
                      <div>
                        <span>Viento medio</span>
                        <strong>{comparisonRecord.viento_medio_kmh.toFixed(1)} km/h</strong>
                        <small>{comparisonRecord.variacion_viento_pct === null
                          ? 'Sin promedio previo'
                          : `${comparisonRecord.variacion_viento_pct >= 0 ? '+' : ''}${comparisonRecord.variacion_viento_pct.toFixed(1)}% vs. histórico previo`}</small>
                      </div>
                    </div>
                    <div className="interannual-foot">
                      <span>{comparisonRecord.meses_disponibles}/12 meses disponibles</span>
                      <span>Disp. Tmax ±{comparisonRecord.dispersion_tmax_c.toFixed(1)} °C</span>
                      <span>Disp. lluvia ±{comparisonRecord.dispersion_precip_mm.toFixed(1)} mm</span>
                    </div>
                    {!comparisonRecord.datos_completos && (
                      <p className="interannual-warning">El año seleccionado no tiene los 12 meses completos; compara únicamente con los meses disponibles.</p>
                    )}
                  </>
                ) : (
                  <p className="interannual-warning">No hay datos reales para esta ubicación y año. Seleccione otro municipio o año disponible.</p>
                )}
              </section>
              <div className="price-forecast-controls">
                <div className="price-location-reference">
                  <span>Referencia asociada a la ubicación</span>
                  <strong>{priceLocationReference.description}</strong>
                  <small>{locationOverride?.city ?? regionData.city} · {selectedLocation.latitude.toFixed(4)}, {selectedLocation.longitude.toFixed(4)}</small>
                </div>
              </div>
              <div className="recommendation-count" aria-live="polite">
                {matchingCrops.length} {matchingCrops.length === 1 ? 'cultivo' : 'cultivos'} en catálogo · estimación basada en FAOSTAT; directorio API opcional
              </div>

              <div className="crop-list" id="crop-catalog">
                {filteredCrops.map((item, index) => {
                  const suitability = cropSuitability(item.name)
                  const hasClimateSuitability = Number.isFinite(suitability?.currentScore)
                  const cropPriceSeries = findCropPriceSeries(
                    observatorioData,
                    item.name,
                    priceRegion,
                    priceLocationReference.country,
                  )
                  const cropPriceEstimate = createQuarterPriceEstimate(
                    cropPriceSeries,
                    CURRENT_PRICE_QUARTER,
                  )
                  const historicalPrices = faostatAnnualPricesPerKg(cropPriceSeries)
                  const historicalYearRange = historicalPrices.length
                    ? `${historicalPrices[0].year}–${historicalPrices[historicalPrices.length - 1].year}`
                    : null
                  const priceInterval = cropPriceEstimate
                    ? formatPriceRange(
                      cropPriceEstimate.inferior,
                      cropPriceEstimate.superior,
                      exchange.rate?.mxnToUsd,
                    )
                    : null
                  return (
                  <article className={`crop-card ${crop === item.name ? 'highlight' : ''}`} key={item.name}>
                    <div className="crop-rank">{String(index + 1).padStart(2, '0')}</div>
                    <div className="crop-emoji">{cropIcons[item.name]}</div>
                    <div className="crop-info">
                      <h3><button className="crop-name-button" onClick={() => selectCrop(item.name)}>{item.name}</button></h3>
                      {hasClimateSuitability && (
                        <p>
                          Open-Meteo · {suitability.currentScore}%{suitability.classification
                            ? ` · ${suitability.classification}`
                            : ''}
                        </p>
                      )}
                    </div>
                    <div className="crop-price">
                      <span>Estimación no oficial · {CURRENT_PRICE_QUARTER}</span>
                      {cropPriceEstimate ? (
                        <>
                          <strong>{formatPricePerKg(cropPriceEstimate.noOficial, exchange.rate?.mxnToUsd)}</strong>
                          {historicalYearRange && (
                            <small>
                              Base FAOSTAT histórica {historicalYearRange}
                              {cropPriceSeries.frecuencia === 'anual' ? ' · proyección anual sin ajuste estacional' : ''}
                            </small>
                          )}
                          {priceInterval && <small>Intervalo predictivo aprox. 95%: {priceInterval}</small>}
                        </>
                      ) : (
                        <strong>Estimación {CURRENT_PRICE_QUARTER} no disponible</strong>
                      )}
                    </div>
                    <button onClick={() => selectCrop(item.name)}>
                      Ver puntos <ChevronRight size={16} />
                    </button>
                  </article>
                  )
                })}
                {matchingCrops.length === 0 && (
                  <div className="crop-empty crop-empty-main">
                    <span>No hay cultivos que coincidan con esos filtros.</span>
                    <button onClick={clearCropFilters}>Limpiar filtros</button>
                  </div>
                )}
              </div>
            </section>

            <section className={`map-section ${mobileSection !== 'map' ? 'mobile-hidden' : ''}`}>
              <div className="map-heading">
                <div>
                  <span>COMPRADORES API · REFERENCIAS REGIONALES</span>
                  <h2>{crop}</h2>
                </div>
                <div className="map-heading-actions">
                  <div className="map-count">
                    <Users size={16} />
                        <span aria-label={`${visibleBuyers.filter((buyer) => !buyer.isReferencePoint && !buyer.isDirectoryMarket).length} registros API, ${visibleBuyers.filter((buyer) => buyer.isReferencePoint).length} referencias, ${visibleBuyers.filter((buyer) => buyer.isDirectoryMarket).length} centrales del directorio y ${mappedMarketsRequest.locations.length} ubicaciones OSM`}>
                          {`${visibleBuyers.filter((buyer) => !buyer.isReferencePoint && !buyer.isDirectoryMarket).length} API · ${
                            visibleBuyers.filter((buyer) => buyer.isReferencePoint).length
                          } ref · ${visibleBuyers.filter((buyer) => buyer.isDirectoryMarket).length} centrales · ${
                        mappedMarketsRequest.error ? 'OSM error' : mappedMarketsRequest.status === 'cache'
                          ? 'OSM caché' : mappedMarketsRequest.loading
                          ? 'OSM…'
                          : `${mappedMarketsRequest.locations.length} OSM`
                      }`}
                    </span>
                  </div>
                  {!isMobile && cropsCollapsed && (
                    <button
                      className="expand-crops-button"
                      aria-label="Mostrar catálogo de cultivos"
                      aria-controls="crop-catalog"
                      aria-expanded={false}
                      onClick={() => setCropsCollapsed(false)}
                    >
                      <ChevronRight size={17} /> Cultivos
                    </button>
                  )}
                </div>
              </div>
              <div className="map-frame">
                {(!isMobile || mobileSection === 'map') ? (
                  <MapContainer
                    center={mapCenter}
                    zoom={mapZoom}
                    minZoom={MIN_MAP_ZOOM}
                    maxZoom={MAX_MAP_ZOOM}
                    maxBounds={MAP_BOUNDS}
                    maxBoundsViscosity={1}
                    scrollWheelZoom
                    className="leaflet-map"
                  >
                  <MapFitBuyers
                  buyers={visibleBuyers}
                  locations={mappedMarketsRequest.locations}
                  fallbackCenter={mapCenter}
                  fallbackZoom={mapZoom}
                  refreshKey={`${mobileSection}-${activeTab}-${cropsCollapsed && !isMobile ? 'collapsed' : 'expanded'}`}
                  focusPoint={parcelPoint}
                  />
                  {activeRoute && selectedBuyer && (
                    <>
                      <FitRouteBounds route={activeRoute} />
                      {routeOptions.filter((item) =>
                        Array.isArray(item.coordinates)
                        && item.coordinates.length > 1
                        && item.coordinates.every(isValidMapPoint),
                      ).map((item, index) => (
                        <Polyline
                          key={item.id}
                          positions={item.coordinates}
                          pathOptions={{
                            color: index === 0 ? '#205e78' : '#c1812d',
                            weight: item.id === activeRoute.id ? 7 : 4,
                            opacity: item.id === activeRoute.id ? 0.95 : 0.58,
                            dashArray: index === 0 ? undefined : '10 9',
                          }}
                          eventHandlers={{ click: () => setSelectedRouteId(item.id) }}
                        />
                      ))}
                      {activeRoute.tolls.filter((toll) =>
                        isValidMapPoint([toll.latitude, toll.longitude]),
                      ).map((toll, index) => (
                        <Marker
                          key={`${activeRoute.id}-${toll.id}-${index}`}
                          position={[toll.latitude, toll.longitude]}
                          icon={tollIcon}
                        >
                          <Popup>
                            <div className="toll-popup">
                              <strong>{toll.name}</strong>
                              <span>{toll.road}</span>
                              <b>{toll.isCongestionZone ? 'Cargo vial' : 'Tarifa del vehículo'}</b>
                              <small>Vehículo: {vehicleType === '2AxlesAuto'
                                ? 'Pickup / Camioneta (2 ejes)'
                                : 'Camión de carga (perfil de 3 ejes)'}</small>
                              <span className="toll-popup-price">
                                {formatRouteMoney(toll.price === null
                                  ? null
                                  : { amount: toll.price, currency: toll.currency })}
                              </span>
                              {toll.paymentMethod && <small>Método: {toll.paymentMethod}</small>}
                              <small>Fuente: <a href="https://tollguru.com/" target="_blank" rel="noreferrer">TollGuru</a> · consulta {formatRouteQueryTime(routeResult.queriedAt)}</small>
                              <small>La hora de consulta no confirma la fecha de vigencia de la tarifa.</small>
                            </div>
                          </Popup>
                        </Marker>
                      ))}
                    </>
                  )}
                  <MapClickHandler enabled={markParcel} onSelect={(lat, lng) => {
                    setPointAndWeather(lat, lng)
                  }} />
                  <TileLayer
                    noWrap
                    minZoom={MIN_MAP_ZOOM}
                    maxZoom={MAX_MAP_ZOOM}
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
                    url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  {parcelPoint && (
                    <Marker position={parcelPoint} icon={parcelIcon}>
                      <Popup>
                        <div className="buyer-popup">
                          <strong>Mi parcela</strong>
                          <span>{parcelPoint[0].toFixed(4)}, {parcelPoint[1].toFixed(4)}</span>
                        </div>
                      </Popup>
                    </Marker>
                  )}
                  {visibleBuyers.filter(isValidMapLocation).map((buyer) => (
                    <Marker
                      key={buyer.id}
                      position={[buyer.lat, buyer.lng]}
                      icon={buyer.isReferencePoint ? referencePointIcon() : buyerIcon()}
                      eventHandlers={{ click: () => selectBuyer(buyer) }}
                    >
                      <Popup>
                        <div className="buyer-popup">
                          <strong>{buyer.name}</strong>
                          <span>{buyer.city}, {buyer.country}</span>
                          <span>{buyer.isReferencePoint
                            ? referenceOnlyMessage
                            : 'Consulta la ficha lateral para el precio FAOSTAT, directorio y rutas.'}</span>
                        </div>
                      </Popup>
                    </Marker>
                  ))}
                  {mappedMarketsRequest.locations.filter(isValidMapLocation).map((location) => (
                    <Marker
                      key={location.id}
                      position={[location.lat, location.lng]}
                      icon={mappedMarketIcon()}
                      eventHandlers={{ click: () => selectBuyer(location) }}
                    >
                      <Popup>
                        <div className="buyer-popup">
                          <strong>{location.name}</strong>
                          <span>{location.city || 'Ciudad no especificada'}{location.country ? `, ${location.country}` : ''}</span>
                          <span>{location.category}</span>
                          <span>Consulta la ficha lateral para referencias y rutas.</span>
                        </div>
                      </Popup>
                    </Marker>
                  ))}
                  </MapContainer>
                ) : <div className="map-placeholder">Abre la pestaña Mapa para explorar compradores.</div>}
              </div>

              {selectedBuyer && (
                <aside className="buyer-drawer">
                  <button className="drawer-close" aria-label="Cerrar ficha del punto" onClick={() => {
                    invalidateRoute()
                    setSelectedBuyer(null)
                  }}><X size={18} /></button>
                  <span className="drawer-label">
                    {selectedBuyer.isDirectoryMarket
                      ? 'CENTRAL MAYORISTA · DIRECTORIO REFERENCIAL'
                      : selectedBuyer.isReferencePoint
                      ? 'PUNTO REGIONAL · COMPRADOR NO VERIFICADO'
                      : selectedBuyer.isMappedPlace
                        ? 'UBICACIÓN OSM · COMPRADOR NO CONFIRMADO'
                        : 'COMPRADOR REPORTADO POR API'}
                  </span>
                  <h3>{selectedBuyer.name}</h3>
                  <p><MapPin size={15} /> {[selectedBuyer.city, selectedBuyer.state, selectedBuyer.country].filter(Boolean).join(', ') || 'Dirección no especificada en la fuente'}</p>
                  {(selectedBuyer.isMappedPlace || selectedBuyer.isReferencePoint || selectedBuyer.isDirectoryMarket) && <p>{selectedBuyer.category}</p>}
                  <div className="buyer-drawer-details">
                    <BuyerDetails
                      buyer={selectedBuyer}
                      crop={crop}
                      exchangeRate={exchange.rate}
                      faostatSimulation={buyerFaostatSimulation}
                    />
                  </div>
                  <button
                    className="route-trigger min-h-[44px]"
                    aria-expanded={routePanelOpen}
                    onClick={() => routePanelOpen ? setRoutePanelOpen(false) : openRoutePanel()}
                  >
                    <RouteIcon size={17} /> ¿Cómo llegar?
                  </button>
                  {routePanelOpen && (
                    <div className="route-panel">
                      {(selectedBuyer.isReferencePoint || selectedBuyer.isDirectoryMarket) && (
                        <p className="route-disclosure">
                          El destino usa coordenadas referenciales y no confirma comprador, inventario ni condiciones. Verifica la dirección y operación directamente antes de iniciar el viaje.
                        </p>
                      )}
                      {routeError && <p className="route-error" role="alert">{routeError}</p>}
                      <label className="route-vehicle-select">
                        <span>Tipo de vehículo</span>
                        <select
                          className="min-h-[44px]"
                          value={vehicleType}
                          onChange={(event) => changeVehicleType(event.target.value)}
                        >
                          <option value="2AxlesAuto">Pickup / Camioneta (2 ejes)</option>
                          <option value="3AxlesTruck">Camión de carga (3+ ejes)</option>
                        </select>
                      </label>
                      {vehicleType === '3AxlesTruck' && (
                        <small className="route-disclosure">
                          TollGuru usa el perfil de 3 ejes; para vehículos de 4 o más ejes, verifica la tarifa con el operador.
                        </small>
                      )}
                      {!parcelPoint ? (
                        <>
                          <p className="route-prompt">Para calcular las rutas, primero indica el punto de partida:</p>
                          <div className="route-origin-actions">
                            <button className="min-h-[44px]" onClick={useCurrentLocation}>
                              <LocateFixed size={16} /> Usar mi ubicación
                            </button>
                            <button className="min-h-[44px]" onClick={markRouteOrigin}>
                              <MapPinned size={16} /> Marcar parcela
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="route-origin-row">
                            <p className="route-origin-status">
                              <MapPin size={15} /> Origen: {originType === 'gps' ? 'tu ubicación' : 'parcela'} · {parcelPoint[0].toFixed(4)}, {parcelPoint[1].toFixed(4)}
                            </p>
                            <button className="route-change-origin min-h-[44px]" onClick={markRouteOrigin}>Cambiar</button>
                          </div>
                          <button
                            className="route-calculate min-h-[44px]"
                            onClick={() => calculateRoutes()}
                            disabled={routeLoading}
                          >
                            <RouteIcon size={16} /> {routeLoading ? 'Calculando rutas…' : routeResult ? 'Actualizar rutas' : 'Calcular rutas'}
                          </button>
                          {routeLoading && <p className="route-loading" role="status">Consultando servicios de rutas…</p>}
                          {routeResult && (
                            <>
                              <p className={`route-mode ${routeResult.mode}`} role="status">
                                {routeResult.mode === 'api'
                                  ? routeResult.trafficAvailable
                                    ? 'Tarifas y tráfico en tiempo real vía API'
                                    : 'Tarifas vía TollGuru · tráfico actual no disponible'
                                  : routeResult.fallbackNotice}
                              </p>
                              {routeResult.mode === 'api' && (
                                <small className="route-provider">
                                  TollGuru · consultado {formatRouteQueryTime(routeResult.queriedAt)}. La hora indica consulta al servicio, no fecha oficial de publicación de la tarifa.
                                </small>
                              )}
                              {routeOptions.length === 1 && (
                                <p className="route-disclosure">
                                  {routeResult.mode === 'simulation'
                                    ? 'OSRM solo encontró una ruta viable para este trayecto.'
                                    : 'TollGuru devolvió una ruta; no hay una segunda alternativa disponible para este trayecto.'}
                                </p>
                              )}
                              <div className="route-options" aria-label="Rutas disponibles">
                                {routeOptions.map((option) => (
                                  <button
                                    key={option.id}
                                    type="button"
                                    className={`route-option min-h-[44px] ${option.id === activeRoute?.id ? 'active' : ''}`}
                                    aria-pressed={option.id === activeRoute?.id}
                                    onClick={() => setSelectedRouteId(option.id)}
                                  >
                                    <span className="route-option-heading">
                                      <strong>{option.selectionLabel}</strong>
                                      <small>{option.name}</small>
                                    </span>
                                    <span className="route-option-metrics">
                                      <span><b>Distancia</b>{option.distanceKm.toFixed(1)} km</span>
                                      <span>
                                        <b>{option.trafficSeconds === null ? 'Tiempo estimado' : 'Tiempo con tráfico'}</b>
                                        <span><Clock3 size={14} /> {formatDuration(option.trafficSeconds ?? option.durationSeconds)}</span>
                                      </span>
                                      <span>
                                        <b>Casetas</b>
                                        {option.tollTotal
                                          ? formatRouteMoney(option.tollTotal)
                                          : 'Sin datos oficiales'}
                                      </span>
                                    </span>
                                  </button>
                                ))}
                              </div>
                              <p className="route-disclosure">
                                {routeResult.mode === 'simulation'
                                  ? 'OSRM aporta geometría, distancia y tiempo estimado; no informa tráfico real ni casetas. No se muestran tarifas simuladas.'
                                  : 'Tarifas reportadas por TollGuru para el vehículo seleccionado en la moneda nativa de la respuesta. Confirma cargos y vigencia con el operador.'}
                              </p>
                              <div className="route-app-links">
                                <a
                                  className="min-h-[44px]"
                                  href={googleMapsDirectionsUrl(parcelPoint, [selectedBuyer.lat, selectedBuyer.lng])}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  Google Maps <ExternalLink size={14} />
                                </a>
                                <a
                                  className="min-h-[44px]"
                                  href={wazeDestinationUrl([selectedBuyer.lat, selectedBuyer.lng])}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  Waze <ExternalLink size={14} />
                                </a>
                              </div>
                              <p className="route-waze-note">Google Maps abre con origen y destino; Waze usa el GPS actual como origen.</p>
                              <button className="route-clear min-h-[44px]" onClick={() => invalidateRoute(false)}>
                                Limpiar rutas
                              </button>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </aside>
              )}
            </section>
          </div>
        ) : (
          <SourcesView
            market={market}
            climate={climateRequest}
            requirements={cropRequirements}
            mappedMarkets={mappedMarketsRequest}
            localReferenceCount={localReferencePoints.length}
            exchange={exchange}
            crop={crop}
            currentLocation={{
              label: locationOverride?.city ?? regionData.city,
              latitude: selectedLocation.latitude,
              longitude: selectedLocation.longitude,
              status: locationStatus,
              selectedRegion: region,
            }}
            routeResult={routeResult}
            onRefresh={() => {
              market.refresh()
              climateRequest.refresh()
              cropRequirements.refresh()
              exchange.refresh()
              mappedMarketsRequest.refresh()
            }}
            onBack={() => selectTab('observatorio')}
          />
        )}
      </main>
      {activeTab === 'observatorio' && (
        <nav className="mobile-bottom-nav" aria-label="Navegación principal">
          <button className={mobileSection === 'clima' ? 'active' : ''} onClick={() => setMobileSection('clima')}>
            <CloudSun size={19} /><span>Clima & Filtros</span>
          </button>
          <button className={mobileSection === 'crops' ? 'active' : ''} onClick={() => setMobileSection('crops')}>
            <Leaf size={19} /><span>Cultivos</span>
          </button>
          <button className={mobileSection === 'map' ? 'active' : ''} onClick={() => setMobileSection('map')}>
            <MapPin size={19} /><span>Mapa</span>
          </button>
        </nav>
      )}
    </div>
  )
}

function SourcesView({ market, climate, requirements, mappedMarkets, localReferenceCount, exchange, crop, currentLocation, routeResult, onRefresh, onBack }) {
  const [sourceSearch, setSourceSearch] = useState('')
  const [sourceStatus, setSourceStatus] = useState('all')
  const [pipelineData, setPipelineData] = useState(null)
  const [priceChartCrop, setPriceChartCrop] = useState(crop)
  const [analyticalData, setAnalyticalData] = useState({
    e1: null,
    e2: null,
    e3: null,
  })
  const exportedDataRequest = useRef(0)
  const refreshExportedData = useCallback(async () => {
    const requestId = ++exportedDataRequest.current
    const loadJson = async (path) => {
      try {
        const response = await fetch(path, { cache: 'no-store' })
        return response.ok ? await response.json() : null
      } catch {
        return null
      }
    }
    const [pipeline, e1, e2, e3] = await Promise.all([
      loadJson('/data/observatorio.json'),
      loadJson('/data/resultados_e1.json'),
      loadJson('/data/resultados_e2.json'),
      loadJson('/data/resultados_e3.json'),
    ])
    if (requestId !== exportedDataRequest.current) return
    setPipelineData(pipeline)
    setAnalyticalData({ e1, e2, e3 })
  }, [])
  useEffect(() => {
    refreshExportedData()
    return () => { exportedDataRequest.current += 1 }
  }, [refreshExportedData])
  const climateSources = climate.outlook?.sources ?? {}
  const localECOCROPCrops = Object.keys(referenceCatalog.crops ?? {}).length
  const goldDailyRows = pipelineData?.calidad?.oro_diario_filas
  const analysisSampleNote = (count) => Number.isFinite(goldDailyRows)
    && Number.isFinite(count)
    && count !== goldDailyRows
    ? `Se analizaron ${count} de ${goldDailyRows} registros de Capa Oro; el JSON no identifica el criterio de exclusión.`
    : ''
  useEffect(() => setPriceChartCrop(crop), [crop])
  const priceChartLocationReference = getPriceLocationReference(currentLocation)
  const priceChartRegion = priceChartLocationReference.region
  const priceChartCountries = [...new Set(
    (pipelineData?.precios_cultivos?.series ?? [])
      .filter((series) => (
        series.cultivo === priceChartCrop
        && series.region === priceChartRegion
        && series.historial?.length
      ))
      .map((series) => series.detalle_region)
      .filter(Boolean),
  )].sort((left, right) => {
    if (left === regionalAverageSeries) return -1
    if (right === regionalAverageSeries) return 1
    return left.localeCompare(right)
  })
  const priceChartCountry = priceChartCountries.includes(priceChartLocationReference.country)
    ? priceChartLocationReference.country
    : priceChartCountries[0] ?? ''
  const priceChartSeries = findCropPriceSeries(pipelineData, priceChartCrop, priceChartRegion, priceChartCountry)
  const priceCropStatus = pipelineData?.precios_cultivos?.catalogo
    ?.find((item) => item.cultivo === priceChartCrop)
  const priceChartIsAnnual = priceChartSeries?.frecuencia === 'anual'
  const priceChartAnnualHistory = (priceChartSeries?.historial ?? [])
    .filter((item) => /^\d{4}$/.test(item.periodo) && Number(item.periodo) >= 2016 && Number(item.periodo) <= 2026)
  const priceChartLatestReported = priceChartAnnualHistory.reduce(
    (latest, item) => Math.max(latest, Number(item.periodo)),
    0,
  )
  const priceChartUsdPerKg = (value) => convertFaostatPriceToUsdPerKg(priceChartSeries, value)
  const priceChartRows = priceChartIsAnnual
    ? createAnnualQuarterlyRows(priceChartSeries, priceChartUsdPerKg, priceChartLatestReported)
    : createSubannualQuarterlyRows(priceChartSeries, priceChartUsdPerKg)
  const latestReportedQuarter = [...priceChartRows].reverse()
    .find((point) => Number.isFinite(point.historico))
  const price2027Quarter = priceChartRows.find(
    (point) => point.periodo === '2027-T4' && Number.isFinite(point.noOficial),
  )
  const expectedVariationPct = latestReportedQuarter && price2027Quarter && latestReportedQuarter.historico !== 0
    ? (price2027Quarter.noOficial - latestReportedQuarter.historico)
      / Math.abs(latestReportedQuarter.historico) * 100
    : null
  const sourceState = (source, loading) => {
    if (source?.status === 'cache') return 'Dataset cargado · caché local'
    if (source?.connected) return 'API activa · datos cargados'
    if (source?.status === 'loading') return 'Consultando en segundo plano'
    if (source?.error) return `No disponible · ${source.error}`
    if (loading) return 'Consultando API'
    return 'Sin datos disponibles'
  }
  const routeSourceLabel = routeResult?.mode === 'api'
    ? 'TollGuru · datos de la consulta'
    : 'Sin clave configurada · OSRM usa ruta orientativa'
  const matchesSource = (text, status = 'all') => {
    const query = sourceSearch.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es')
    const searchable = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es')
    return (!query || searchable.includes(query)) && (sourceStatus === 'all' || sourceStatus === status)
  }
  return (
    <div className="sources-page">
      <div className="section-heading sources-heading">
        <div>
          <span>CENTRO DE INTEGRACIÓN</span>
          <h1>Fuentes y API</h1>
        </div>
        <div className="sources-actions">
          <button className="sources-back" onClick={onBack} aria-label="Cerrar fuentes y volver al observatorio">
            <X size={16} /> Volver al observatorio
          </button>
          <button onClick={() => { onRefresh(); refreshExportedData() }} disabled={market.loading || climate.loading || requirements.loading || exchange.loading || mappedMarkets.loading}>
            <RefreshCw size={16} /> {market.loading || climate.loading || requirements.loading || exchange.loading || mappedMarkets.loading ? 'Consultando' : 'Actualizar fuentes'}
          </button>
        </div>
      </div>

      <div className="sources-toolbar" role="search" aria-label="Filtrar fuentes y datos">
        <label>
          <Search size={15} />
          <span className="sr-only">Buscar fuente o API</span>
          <input
            type="search"
            value={sourceSearch}
            onChange={(event) => setSourceSearch(event.target.value)}
            placeholder="Buscar fuente, API o cultivo"
          />
        </label>
        <label>
          <span>Estado</span>
          <select value={sourceStatus} onChange={(event) => setSourceStatus(event.target.value)}>
            <option value="all">Todas</option>
            <option value="available">Disponibles</option>
            <option value="pending">Orientativas o pendientes</option>
          </select>
        </label>
        {(sourceSearch || sourceStatus !== 'all') && (
          <button type="button" className="sources-clear" onClick={() => { setSourceSearch(''); setSourceStatus('all') }}>
            <X size={14} /> Limpiar filtros
          </button>
        )}
      </div>

      <section className="current-location-card" aria-label="Ubicación actual">
        <div>
          <span>UBICACIÓN ACTUAL</span>
          <strong>{currentLocation.label}</strong>
          <small>{currentLocation.latitude.toFixed(4)}, {currentLocation.longitude.toFixed(4)}</small>
        </div>
        <span className="source-state">{currentLocation.status || 'Coordenada de referencia activa'}</span>
      </section>

      <section className="data-panel">
        <div className="data-panel-heading">
          <div>
            <span>FUENTES DE PRECIOS · CONEXIONES EXPLÍCITAS</span>
            <h2>Fuentes oficiales y disponibilidad</h2>
          </div>
        </div>
        <p className="price-chart-empty">
          El pipeline carga FAOSTAT como precio anual al productor en el JSON del frontend; no es un feed de cotizaciones en vivo.
          No hay conectores directos activos para SNIIM/SIAP, USDA AMS ni ODEPA. La API opcional <code>VITE_MARKET_PRICES_API</code>
          solo alimenta ubicaciones de un directorio autorizado; el cliente descarta precios y tendencias. Si falta cobertura FAOSTAT,
          la interfaz lo indica y no sustituye el dato con valores ilustrativos. Las credenciales de adaptadores futuros deben permanecer en el servidor.
        </p>
        <ul className="source-list">
          <li><a href="https://www.economia-sniim.gob.mx/" target="_blank" rel="noreferrer">SNIIM · México</a> y <a href="https://www.gob.mx/siap" target="_blank" rel="noreferrer">SIAP</a>: integrar solo mediante canales/datasets cuyo acceso y reutilización estén autorizados.</li>
          <li><a href="https://mymarketnews.ams.usda.gov/" target="_blank" rel="noreferrer">USDA AMS MyMarketNews</a>: API key opcional <code>MARS_API_KEY</code> solo como secreto del servidor/proxy, nunca como <code>VITE_*</code>.</li>
          <li><a href="https://www.odepa.gob.cl/estadisticas-del-sector" target="_blank" rel="noreferrer">ODEPA · Chile</a>: datasets oficiales abiertos, sujetos a sus licencias y términos vigentes.</li>
          <li><a href="https://www.fao.org/faostat/en/#data/PP" target="_blank" rel="noreferrer">FAOSTAT</a>: precio al productor anual, no precio mayorista; se mantiene separado en el histórico.</li>
        </ul>
        <h3>Directorio de centrales y terminales · coordenadas aproximadas</h3>
        <p className="price-chart-empty">{referenceCatalog.marketCentersNotice}</p>
        <ul className="market-center-list" aria-label="Centrales de abasto y mercados mayoristas">
          {referenceCatalog.marketCenters.map((center) => {
            const locality = center.city === center.state || center.city.endsWith(`, ${center.state}`)
              ? center.city
              : `${center.city}, ${center.state}`
            return (
              <li key={center.id} className="market-center-card">
                <div className="market-center-heading">
                  <a href={center.sourceUrl} target="_blank" rel="noreferrer">{center.name}</a>
                  <span className="market-center-badge">Referencia</span>
                </div>
                <div className="market-center-field">
                  <span className="market-center-field-label">Ubicación</span>
                  <span>{locality}, {center.country}</span>
                </div>
                <div className="market-center-field">
                  <span className="market-center-field-label">Coordenadas</span>
                  <span className="market-center-coordinates">{center.lat.toFixed(4)}, {center.lng.toFixed(4)}</span>
                </div>
                <p className="market-center-note">
                  <strong>Verificación pendiente.</strong> {center.assortmentNote}
                </p>
              </li>
            )
          })}
        </ul>
      </section>

      <section id="crop-price-history" className="data-panel crop-price-history">
        <div className="data-panel-heading">
          <div>
            <span>HISTÓRICO CURADO Y PROYECCIÓN</span>
            <h2>Precio al productor · FAOSTAT</h2>
          </div>
          <div className="price-chart-selectors">
            <label>
              Cultivo
              <select value={priceChartCrop} onChange={(event) => setPriceChartCrop(event.target.value)}>
                {crops.map(({ name }) => <option key={name}>{name}</option>)}
              </select>
            </label>
            <div className="price-location-reference">
              <span>Ubicación marcada · referencia automática</span>
              <strong>{priceChartLocationReference.description}</strong>
              <small>{currentLocation.label} · {currentLocation.latitude.toFixed(4)}, {currentLocation.longitude.toFixed(4)}</small>
            </div>
          </div>
        </div>
        {priceChartSeries ? (
          <>
            <div className="price-chart-meta">
              <span>{priceChartSeries.cobertura.periodos_disponibles} {priceChartSeries.frecuencia === 'anual' ? 'años' : 'meses'} · {priceChartSeries.cobertura.inicio} a {priceChartSeries.cobertura.fin}</span>
              <span>{priceChartSeries.cobertura.cinco_anios_completos
                ? '5 años consecutivos reportados'
                : 'Hay años faltantes; los huecos no se presentan como observaciones'}</span>
              <span>{priceChartSeries.moneda}/{priceChartSeries.unidad}</span>
              <span>{priceChartSeries.fuente} · {priceChartSeries.detalle_region} · {priceChartSeries.licencia}</span>
              <span>{priceChartSeries.item_fuente} · {priceChartSeries.tipo_coincidencia}</span>
              {priceChartSeries.metodo_agregacion && <span>{priceChartSeries.metodo_agregacion}</span>}
              <a href={priceChartSeries.fuente_url} target="_blank" rel="noreferrer">Dataset FAOSTAT</a>
            </div>
            {priceChartRows.some((point) => Number.isFinite(point.historico) || Number.isFinite(point.noOficial)) ? (
              <>
                <div className="price-summary-card" aria-label="Resumen de precio y predicción">
                    <div>
                      <span>Último cierre reportado</span>
                      <strong>{latestReportedQuarter
                        ? formatPricePerKg(latestReportedQuarter.historico, exchange.rate?.mxnToUsd)
                        : 'No disponible'}</strong>
                      <small>{latestReportedQuarter?.periodo ?? 'Sin trimestre reportado'} · FAOSTAT, precio al productor</small>
                    </div>
                    <div>
                      <span>Precio estimado 2027-T4 (No oficial)</span>
                      <strong>{price2027Quarter
                        ? formatPricePerKg(price2027Quarter.noOficial, exchange.rate?.mxnToUsd)
                        : 'Sin predicción disponible'}</strong>
                      <small>Estimación trimestral · intervalo aproximado del 95%</small>
                    </div>
                    <div>
                      <span>Variación esperada (%)</span>
                      <strong>{expectedVariationPct === null
                        ? 'No disponible'
                        : `${expectedVariationPct >= 0 ? '+' : ''}${expectedVariationPct.toFixed(2)}%`}</strong>
                      <small>Respecto al último dato reportado</small>
                    </div>
                </div>
                <div className="price-chart-legend" aria-label="Leyenda del gráfico">
                  <span><i className="reported" /> Histórico reportado · FAOSTAT ({priceChartIsAnnual ? `cierres T4 hasta ${latestReportedQuarter?.periodo ?? 'sin datos'}` : 'datos agregados por trimestre'})</span>
                  <span><i className="estimated" /> Trimestres interpolados y proyección (No oficial)</span>
                </div>
                <p className="price-chart-empty">
                  {priceChartIsAnnual
                    ? 'FAOSTAT reporta precios anuales: sus cierres se muestran en T4; los demás trimestres interpolados y la proyección futura son estimaciones no oficiales.'
                    : 'Las observaciones mensuales o trimestrales se agregan por trimestre; las proyecciones futuras se marcan como estimaciones no oficiales.'}
                  {' '}La banda sombreada representa el intervalo estimado del 95%.
                </p>
                <div className="price-chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={priceChartRows} margin={{ top: 10, right: 24, left: 8, bottom: 4 }}>
                      <CartesianGrid stroke="#DCE1DE" strokeDasharray="3 3" />
                      <XAxis
                        dataKey="periodo"
                        interval={0}
                        tick={{ fill: '#636E68', fontSize: 9 }}
                        tickFormatter={(value, index) => String(value).endsWith('-T1') || index === priceChartRows.length - 1 ? value : ''}
                      />
                      <YAxis
                        width={76}
                        tick={{ fill: '#636E68', fontSize: 10 }}
                        tickFormatter={(value) => Number(value).toFixed(2)}
                        label={{ value: 'USD / kg', angle: -90, position: 'insideLeft', fill: '#636E68', fontSize: 10 }}
                      />
                      <ChartTooltip content={<PriceChartTooltip exchangeRate={exchange.rate?.mxnToUsd} />} />
                      <Area type="monotone" dataKey="inferior" stackId="intervalo" name="Banda predictiva 95%" stroke="none" fill="transparent" />
                      <Area type="monotone" dataKey="incertidumbre" stackId="intervalo" name="Banda predictiva 95%" stroke="none" fill="#BDD0C5" fillOpacity={0.45} />
                      <Line type="monotone" dataKey="historico" name="Precio al productor · FAOSTAT" stroke="#173528" strokeWidth={2} dot={{ r: 3, fill: '#173528', stroke: '#FFFFFF' }} activeDot={{ r: 5 }} connectNulls={false} />
                      <Line type="monotone" dataKey="noOficial" name="Interpolación / proyección (No oficial)" stroke="#6B7A72" strokeWidth={2} strokeDasharray="5 4" dot={false} connectNulls={false} />
                      <Line type="monotone" dataKey="inferior" name="Límite inferior 95%" stroke="#9AA69F" strokeDasharray="2 4" dot={false} />
                      <Line type="monotone" dataKey="superior" name="Límite superior 95%" stroke="#9AA69F" strokeDasharray="2 4" dot={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </>
            ) : (
              <p className="price-chart-empty">No hay observaciones FAOSTAT entre 2016 y 2026 para graficar esta combinación; no se generan cifras sintéticas.</p>
            )}
          </>
        ) : (
          <p className="price-chart-empty">
          {priceChartRegion === 'Sin cobertura'
            ? 'No hay cobertura FAOSTAT asociable a estas coordenadas; no se asigna un país ni se inventa una serie.'
            : priceCropStatus?.sin_item_directo
              ? `FAOSTAT no ofrece una partida directa para ${priceChartCrop}; no se usa un cultivo sustituto.`
              : priceCropStatus
                ? `FAOSTAT no reporta precios para ${priceChartCrop} en ${priceChartCountry || priceChartRegion}.`
                : pipelineData?.precios_cultivos?.nota ?? 'No hay históricos de precios en Capa Oro para esta combinación. No se estiman valores sin datos.'}
          </p>
        )}
      <p className="price-chart-disclaimer">
        El histórico son precios reportados por FAOSTAT al productor, en USD/tonelada y a escala nacional; no son cotizaciones locales. Solo el puente estimado y la predicción futura se marcan No oficial. FAOSTAT requiere atribución y restringe promocionar productos o servicios con estos datos.
      </p>
      {pipelineData?.precios_cultivos?.catalogo?.length > 0 && (
        <div className="price-series-coverage" aria-label="Cobertura de las 21 categorías de cultivos">
          {pipelineData.precios_cultivos.catalogo.map((item) => (
            <button
              type="button"
              key={item.cultivo}
              className="price-coverage-button"
              aria-pressed={priceChartCrop === item.cultivo}
              onClick={() => {
                setPriceChartCrop(item.cultivo)
                document.getElementById('crop-price-history')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }}
            >
              <strong>{item.cultivo}</strong>
              <span>{item.sin_item_directo
                ? 'Sin partida FAOSTAT directa'
                : `${item.paises_con_datos?.length ?? 0} países · ${item.mapeos?.[0]?.tipo_coincidencia ?? 'partida FAOSTAT'}`}</span>
            </button>
          ))}
        </div>
      )}
      </section>

      <div className="source-cards">
        <article hidden={!matchesSource('capa oro pipeline datos procesados calidad linaje', pipelineData ? 'available' : 'pending')}>
          <div className="source-icon weather"><Database size={22} /></div>
          <div>
            <span>DATOS PROCESADOS DEL PIPELINE</span>
            <h3>Capa Oro · React JSON</h3>
            <a href="/data/observatorio.json" target="_blank" rel="noreferrer">Abrir JSON exportado</a>
          </div>
          <div className={`source-state ${pipelineData ? '' : 'demo'}`}>
            <i /> {pipelineData
              ? `Dataset activo · ${pipelineData.municipios?.length ?? 0} municipios · ${pipelineData.periodo?.inicio ?? 'inicio'} a ${pipelineData.periodo?.fin ?? 'fin'}`
              : 'Dato no disponible · ejecución pendiente'}
          </div>
          {pipelineData?.linaje?.fallos !== undefined && (
            <small className="source-card-note">Linaje: {pipelineData.linaje.fallos} fallos · {pipelineData.linaje.valores_revisados ?? 0} valores revisados.</small>
          )}
        </article>
        <article hidden={!matchesSource('FAOSTAT precios al productor historico', pipelineData?.precios_cultivos?.series?.length ? 'available' : 'pending')}>
          <div className="source-icon market"><Database size={22} /></div>
          <div>
            <span>PRECIOS AGRÍCOLAS</span>
            <h3>FAOSTAT · precio al productor</h3>
            <a href="https://www.fao.org/faostat/en/#data/PP" target="_blank" rel="noreferrer">Dataset y documentación</a>
          </div>
          <div className={`source-state ${pipelineData?.precios_cultivos?.series?.length ? '' : 'demo'}`}>
            <i /> {pipelineData?.precios_cultivos?.series?.length
              ? `Dataset cargado · ${pipelineData.precios_cultivos.series.length} series`
              : 'Dataset local no disponible'}
          </div>
          <small className="source-card-note">Valores reportados por FAOSTAT a escala nacional en USD/tonelada; no son cotizaciones municipales. Los puentes y proyecciones se identifican como no oficiales.</small>
        </article>
        <article hidden={!matchesSource('E1 pronostico serie tiempo ADF descomposicion modelos intervalos', analyticalData.e1 ? 'available' : 'pending')}>
          <div className="source-icon weather"><Activity size={22} /></div>
          <div>
            <span>ANÁLISIS E1</span>
            <h3>Series, pronóstico e incertidumbre</h3>
            <a href="/data/resultados_e1.json" target="_blank" rel="noreferrer">Abrir resultados JSON</a>
          </div>
          <div className={`source-state ${analyticalData.e1 ? '' : 'demo'}`}>
            <i /> {analyticalData.e1
              ? `${Object.keys(analyticalData.e1.municipios ?? {}).length} municipios analizados`
              : 'Dato no disponible · modelo pendiente'}
          </div>
          {analyticalData.e1 && (
            <small className="source-card-note">
              ADF, ACF/PACF, descomposición y 4 modelos por municipio. El MAPE puede crecer mucho si la precipitación real está cerca de cero; interprétalo junto con MAE y RMSE.
            </small>
          )}
        </article>
        <article hidden={!matchesSource('E2 factorial ANOVA interaccion diseno completo fraccionado', analyticalData.e2 ? 'available' : 'pending')}>
          <div className="source-icon market"><Database size={22} /></div>
          <div>
            <span>ANÁLISIS E2</span>
            <h3>Factorial y ANOVA de dos vías</h3>
            <a href="/data/resultados_e2.json" target="_blank" rel="noreferrer">Abrir resultados JSON</a>
          </div>
          <div className={`source-state ${analyticalData.e2 ? '' : 'demo'}`}>
            <i /> {analyticalData.e2
              ? analyticalData.e2.tipo === 'analisis_observacional_exploratorio'
                ? 'Análisis observacional · no experimento'
                : 'Resultados disponibles'
              : 'Dato no disponible · experimento pendiente'}
          </div>
          {analyticalData.e2?.advertencia && (
            <small className="source-card-note">{analyticalData.e2.advertencia}</small>
          )}
          {analyticalData.e2 && analysisSampleNote(analyticalData.e2.n_observaciones) && (
            <small className="source-card-note">{analysisSampleNote(analyticalData.e2.n_observaciones)}</small>
          )}
          {analyticalData.e2?.anova_tipo_2 && (
            <small className="source-card-note">
              p ANOVA — municipio: {formatPValue(analyticalData.e2.anova_tipo_2['C(municipio)']?.p_valor)} ·
              temporada: {formatPValue(analyticalData.e2.anova_tipo_2['C(temporada_mensual)']?.p_valor)} ·
              interacción: {formatPValue(analyticalData.e2.anova_tipo_2['C(municipio):C(temporada_mensual)']?.p_valor)} ·
              Shapiro residuos: {formatPValue(analyticalData.e2.supuestos?.shapiro_residuos?.p_valor)}.
            </small>
          )}
        </article>
        <article hidden={!matchesSource('E3 PCA MANOVA Mahalanobis Mardia componente multivariado', analyticalData.e3 ? 'available' : 'pending')}>
          <div className="source-icon weather"><Activity size={22} /></div>
          <div>
            <span>ANÁLISIS E3</span>
            <h3>PCA, Mahalanobis y MANOVA</h3>
            <a href="/data/resultados_e3.json" target="_blank" rel="noreferrer">Abrir resultados JSON</a>
            {' '}
            {analyticalData.e3?.biplot && <a href="/data/pca_biplot.png" target="_blank" rel="noreferrer">Biplot PNG</a>}
          </div>
          <div className={`source-state ${analyticalData.e3 ? '' : 'demo'}`}>
            <i /> {analyticalData.e3
              ? `${analyticalData.e3.n_observaciones ?? 0} observaciones · ${analyticalData.e3.variables?.length ?? 0} variables`
              : 'Dato no disponible · análisis pendiente'}
          </div>
          {analyticalData.e3?.normalidad_multivariada && (
            <small className="source-card-note">{analyticalData.e3.normalidad_multivariada.estado}</small>
          )}
          {analyticalData.e3 && analysisSampleNote(analyticalData.e3.n_observaciones) && (
            <small className="source-card-note">{analysisSampleNote(analyticalData.e3.n_observaciones)}</small>
          )}
          {analyticalData.e3?.manova && (
            <small className="source-card-note">
              MANOVA — Wilks Λ: {analyticalData.e3.manova.wilks?.Value === 0
                ? 'no resoluble en el JSON'
                : analyticalData.e3.manova.wilks?.Value?.toFixed(6) ?? 'no disponible'} (p {formatPValue(analyticalData.e3.manova.wilks?.['Pr > F'] ?? NaN)}) ·
              Pillai V: {analyticalData.e3.manova.pillai?.Value?.toFixed(6) ?? 'no disponible'} (p {formatPValue(analyticalData.e3.manova.pillai?.['Pr > F'] ?? NaN)}).
            </small>
          )}
        </article>
        <article hidden={!matchesSource('calidad PSP disponibilidad MTBF MTTR linaje cobertura', pipelineData ? 'available' : 'pending')}>
          <div className="source-icon market"><Database size={22} /></div>
          <div>
            <span>CALIDAD PSP</span>
            <h3>Disponibilidad, MTBF, MTTR y linaje</h3>
            <a href="/data/observatorio.json" target="_blank" rel="noreferrer">Abrir métricas exportadas</a>
          </div>
          <div className={`source-state ${pipelineData?.psp ? '' : 'demo'}`}>
            <i /> {pipelineData?.psp?.disponibilidad_pct !== undefined
              ? `Disponibilidad ${pipelineData.psp.disponibilidad_pct}%`
              : 'Métricas pendientes'}
          </div>
          {pipelineData?.psp && (
            <small className="source-card-note">
              MTBF: {pipelineData.psp.mtbf_horas ?? 'no disponible'} h ·
              MTTR: {pipelineData.psp.mttr_segundos ?? 'no disponible'} s ·
              objetivo: {pipelineData.psp.objetivo_disponibilidad_pct}%.
            </small>
          )}
        </article>
        <article hidden={!matchesSource('condiciones actuales Open-Meteo Forecast API clima', ['connected', 'cache'].includes(climateSources.current?.status) ? 'available' : 'pending')}>
          <div className="source-icon weather"><CloudSun size={22} /></div>
          <div>
            <span>CONDICIONES ACTUALES</span>
            <h3>Open-Meteo Forecast API</h3>
            <a href="https://open-meteo.com/en/docs" target="_blank" rel="noreferrer">Documentación</a>
          </div>
          <div className={`source-state ${climateSources.current?.connected ? '' : 'demo'}`}>
            <i /> {sourceState(climateSources.current, climate.loading)}
          </div>
          {climateSources.current?.error && <small className={climateSources.current.status === 'cache' ? 'source-card-note' : 'source-card-error'}>{climateSources.current.error}</small>}
        </article>
        <article hidden={!matchesSource('pronostico rapido 7 dias Open-Meteo clima', ['connected', 'cache'].includes(climateSources.quickForecast?.status) ? 'available' : 'pending')}>
          <div className="source-icon weather"><Activity size={22} /></div>
          <div>
            <span>PRONÓSTICO RÁPIDO</span>
            <h3>Open-Meteo · 7 días</h3>
            <a href="https://open-meteo.com/en/docs" target="_blank" rel="noreferrer">Documentación</a>
          </div>
          <div className={`source-state ${climateSources.quickForecast?.connected ? '' : 'demo'}`}>
            <i /> {sourceState(climateSources.quickForecast, climate.loading)}
          </div>
          {climateSources.quickForecast?.error && <small className="source-card-note">{climateSources.quickForecast.error}</small>}
        </article>
        <article hidden={!matchesSource('historico reanalisis Open-Meteo Historical Weather clima', ['connected', 'cache'].includes(climateSources.historical?.status) ? 'available' : 'pending')}>
          <div className="source-icon weather"><Activity size={22} /></div>
          <div>
            <span>HISTÓRICO / REANÁLISIS</span>
            <h3>Open-Meteo Historical Weather</h3>
            <a href="https://open-meteo.com/en/docs/historical-weather-api" target="_blank" rel="noreferrer">Documentación</a>
          </div>
          <div className={`source-state ${climateSources.historical?.connected ? '' : 'demo'}`}>
            <i /> {sourceState(climateSources.historical, climate.loading)}
          </div>
          {climateSources.historical?.error && <small className={climateSources.historical.status === 'cache' ? 'source-card-note' : 'source-card-error'}>{climateSources.historical.error}</small>}
        </article>
        <article hidden={!matchesSource('rangos agronomicos FAO ECOCROP cultivos', requirements.data || localECOCROPCrops ? 'available' : 'pending')}>
          <div className="source-icon weather"><Leaf size={22} /></div>
          <div>
            <span>RANGOS AGRONÓMICOS</span>
            <h3>{requirements.data?.source.name ?? 'FAO ECOCROP / guías técnicas'}</h3>
            <a href={requirements.data?.source.url ?? 'https://ecocrop.review.fao.org/ecocrop/srv/en/home'} target="_blank" rel="noreferrer">Fuente de referencia</a>
          </div>
          <div className={`source-state ${requirements.data || localECOCROPCrops ? '' : 'demo'}`}>
            <i /> {requirements.data
              ? `Dataset activo · ${formatSourceDate(requirements.data.updatedAt)}`
              : localECOCROPCrops
                ? `Dataset local orientativo · ${localECOCROPCrops} cultivos${requirements.loading ? ' · actualización opcional en curso' : ''}`
                : requirements.isConfigured ? 'Dataset no disponible · API sin datos válidos' : 'Sin datos locales ni API configurada'}
          </div>
          {requirements.error && localECOCROPCrops > 0 && <small className="source-card-note">La consulta opcional no respondió; se conserva el catálogo local orientativo.</small>}
          {requirements.error && !localECOCROPCrops && <small className="source-card-error">{requirements.error}</small>}
          <small className="source-card-note">Sin API conectada se usan rangos ilustrativos locales, no oficiales ni verificados. La puntuación compara temperatura y humedad de Open-Meteo y no certifica aptitud productiva ni rendimiento.</small>
        </article>
        <article hidden={!matchesSource('ubicaciones mercados OpenStreetMap Overpass geoespacial', mappedMarkets.status === 'fallback' ? 'pending' : 'available')}>
          <div className="source-icon market"><MapPin size={22} /></div>
          <div>
            <span>UBICACIONES DE MERCADOS</span>
            <h3>OpenStreetMap / Overpass API</h3>
            <a href="https://wiki.openstreetmap.org/wiki/Overpass_API" target="_blank" rel="noreferrer">API · licencia ODbL</a>
          </div>
          <div className={`source-state ${mappedMarkets.status === 'fallback' || mappedMarkets.status === 'cache' ? 'demo' : ''}`}>
            <i /> {mappedMarkets.loading && mappedMarkets.locations.length
              ? `${mappedMarkets.locations.length} ubicaciones en caché · actualizando`
              : mappedMarkets.loading
                ? 'Consultando Overpass'
                : mappedMarkets.status === 'fallback'
                ? `Respaldo local · ${localReferenceCount} puntos orientativos`
                : mappedMarkets.status === 'cache'
                  ? `${mappedMarkets.locations.length} ubicaciones · caché local`
                  : `${mappedMarkets.locations.length} ubicaciones mapeadas en el área`}
          </div>
          {mappedMarkets.warning && <small className="source-card-note">{mappedMarkets.warning}</small>}
          <small className="source-card-note">Un punto mapeado no confirma un comprador, la compra del cultivo ni sus condiciones. Overpass es una API pública de bajo volumen; su robots.txt indica Disallow: /api/. Antes de un despliegue público, confirma la política y el volumen permitido.</small>
        </article>
        <article hidden={!matchesSource('conversion referencia Frankfurter MXN USD cambio', exchange.rate ? 'available' : 'pending')}>
          <div className="source-icon market"><Activity size={22} /></div>
          <div>
            <span>CONVERSIÓN DE REFERENCIA</span>
            <h3>Frankfurter · MXN/USD</h3>
            <a href="https://frankfurter.dev/" target="_blank" rel="noreferrer">Documentación y proveedores</a>
          </div>
          <div className={`source-state ${exchange.status === 'cache' || !exchange.rate ? 'demo' : ''}`}>
            <i /> {exchange.rate
              ? exchange.status === 'cache'
                ? `Dataset cargado · caché local · ${exchange.rate.date}`
                : `Activo · referencia ${exchange.rate.date}`
              : exchange.loading ? 'Consultando tipo de cambio' : 'Conversión no disponible'}
          </div>
          {exchange.warning && <small className="source-card-note">{exchange.warning}</small>}
          {exchange.error && <small className="source-card-error">{exchange.error}</small>}
        </article>
        <article hidden={!matchesSource('fuentes oficiales SNIIM USDA SIAP ODEPA precios mayoristas no conectados', 'pending')}>
          <div className="source-icon market"><Activity size={22} /></div>
          <div>
            <span>FUENTES DE PRECIOS MAYORISTAS · NO CONECTADAS</span>
            <h3>SNIIM / SIAP · USDA AMS · ODEPA</h3>
            <a href="https://www.economia-sniim.gob.mx/" target="_blank" rel="noreferrer">SNIIM México</a>
            {' · '}
            <a href="https://mymarketnews.ams.usda.gov/mymarketnews-api/api-docs" target="_blank" rel="noreferrer">USDA AMS API</a>
          </div>
          <div className="source-state demo">
            <i /> No se importan cotizaciones de estas fuentes
          </div>
          <small className="source-card-note">Los enlaces documentan fuentes oficiales; no significa que exista una conexión activa. La vista solo presenta precios al productor de FAOSTAT.</small>
        </article>
        <article hidden={!matchesSource('directorio mercados compradores API ubicaciones', market.connected ? 'available' : 'pending')}>
          <div className="source-icon market"><Activity size={22} /></div>
          <div>
            <span>DIRECTORIO DE MERCADOS / COMPRADORES</span>
            <h3>{market.source?.name ?? 'API de directorio no configurada'}</h3>
            {market.source && <a href={market.source.url} target="_blank" rel="noreferrer">Fuente declarada</a>}
          </div>
          <div className={`source-state ${market.connected ? '' : 'demo'}`}>
            <i /> {market.connected
              ? 'API conectada · ubicaciones, sin precios'
              : market.isConfigured
                ? 'API configurada · sin ubicaciones válidas'
                : 'Directorio local · API opcional no configurada'}
          </div>
          <small className="source-card-note">El endpoint de directorio no alimenta precios ni tendencias de mercado; las ubicaciones no confirman disponibilidad ni condiciones comerciales.</small>
        </article>
        <article hidden={!matchesSource('rutas trafico casetas TollGuru OSRM', routeResult?.mode === 'api' ? 'available' : 'pending')}>
          <div className="source-icon market"><RouteIcon size={22} /></div>
          <div>
            <span>RUTAS, TRÁFICO Y CASETAS</span>
            <h3>{routeResult?.provider ?? 'TollGuru / OSRM'}</h3>
            <a href={routeResult?.mode === 'simulation'
              ? 'https://project-osrm.org/'
              : 'https://tollguru.com/'} target="_blank" rel="noreferrer">Proveedor</a>
          </div>
          <div className={`source-state ${routeResult?.mode === 'api' ? '' : 'demo'}`}>
            <i /> {routeSourceLabel}
          </div>
          {routeResult?.mode === 'simulation' && (
            <small className="source-card-note">{routeResult.fallbackNotice}</small>
          )}
        </article>
      </div>
      {market.error && <p className="source-error" role="alert">{market.error}</p>}
      {climate.error && <p className="source-error" role="alert">{climate.error}</p>}
      {exchange.error && <p className="source-error" role="alert">{exchange.error}</p>}

      <p className="sources-disclaimer">
        Los precios mostrados son exclusivamente precios al productor reportados por FAOSTAT, en USD/tonelada y a escala nacional; no son precios mayoristas, cotizaciones locales ni ofertas de compra.
        Las simulaciones y proyecciones se identifican como no oficiales. El directorio de mercados puede mostrar ubicaciones referenciales, pero no confirma inventario, comprador ni condiciones.
        La conversión a MXN/kg es solo una referencia derivada y fechada de Frankfurter{exchange.rate ? ` (${exchange.rate.date})` : ''}.
        La API opcional <code>VITE_MARKET_PRICES_API</code> solo aporta datos de ubicación/directorio; se descartan sus precios y tendencias.
        Las fuentes de SNIIM, SIAP, USDA AMS y ODEPA se enlazan para consulta, pero no se extraen ni se declaran conectadas.
      </p>

      <div className="sources-disclaimer">
        Atribución: datos meteorológicos de <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>
        {' '}bajo <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>;
        {' '}la API gratuita es solo para uso no comercial. Las condiciones actuales son del modelo, no de una estación.
        {' '}El pronóstico de 7 días es una salida de modelo y no una observación de estación. Mapa: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>.
        {' '}Los puntos de mercados consultados en Overpass son datos ODbL y no verifican compradores. Las tasas de Frankfurter son de referencia, no tasas de operación intradía.
        {' '}Las rutas provienen de TollGuru cuando la API está conectada; OSRM solo aporta geometría/tiempo estimado,
        sin tarifas ni tráfico en el modo de respaldo.
        {' '}Privacidad: al usar GPS o marcar una parcela, las coordenadas se envían a los proveedores necesarios para consultar clima, ubicaciones o rutas; no se guardan como perfil en esta aplicación.
      </div>

      <details className="json-panel">
        <summary><Database size={16} /> Contrato del endpoint de directorio</summary>
        <p>
          Configura <code>VITE_MARKET_PRICES_API</code> para consultar <code>/prices</code> desde un origen HTTPS.
          La respuesta declara <code>source</code> (name, URL HTTPS y licencia), <code>updatedAt</code> y opcionalmente
          <code>buyers</code> con identificador, nombre, ciudad, país, coordenadas y cultivos del catálogo.
          El cliente descarta cualquier precio o tendencia incluido; los precios de la aplicación provienen exclusivamente de FAOSTAT.
          Verifica la licencia, uso permitido y atribución del proveedor antes de publicar ubicaciones.
        </p>
      </details>
      <details className="json-panel">
        <summary><Leaf size={16} /> Contrato de rangos agronómicos</summary>
        <p>
          Configura <code>VITE_CROP_REQUIREMENTS_API</code> para consultar <code>/requirements</code> con
          <code> source</code> (name, URL HTTPS y licencia), <code>updatedAt</code> y <code>crops</code>.
          Cada cultivo requiere <code>temperatureC</code> y <code>humidityPercent</code>, con <code>min</code>,
          <code>optimum</code> y <code>max</code> respaldados por la fuente. La app calcula el porcentaje como una
          puntuación lineal respecto al óptimo; “Compatible” significa al menos 70% y es solo una estimación climática.
        </p>
      </details>
    </div>
  )
}
