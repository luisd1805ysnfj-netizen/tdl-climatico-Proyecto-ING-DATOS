import { fetchJsonResilient } from './resilientJson'

const OVERPASS_URL = 'https://overpass-api.de/api/interpreter'

function validateCoordinates(latitude, longitude) {
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new TypeError('Se requieren coordenadas válidas para buscar mercados mapeados')
  }
}

function normalizeElements(elements) {
  const locations = new Map()
  for (const element of elements) {
    const tags = element.tags ?? {}
    const latitude = element.lat ?? element.center?.lat
    const longitude = element.lon ?? element.center?.lon
    if (!tags.name || !['node', 'way', 'relation'].includes(element.type) ||
        !Number.isInteger(element.id) ||
        !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
        !Number.isFinite(longitude) || longitude < -180 || longitude > 180) continue
    const category = tags.amenity === 'marketplace' ? 'Mercado mapeado' : 'Comercio mayorista mapeado'
    const id = `osm-${element.type}-${element.id}`
    locations.set(id, {
      id,
      name: tags.name,
      city: tags['addr:city'] ?? tags['addr:town'] ?? tags['addr:village'] ?? '',
      country: tags['addr:country_name'] ?? '',
      state: tags['addr:state'] ?? '',
      lat: latitude,
      lng: longitude,
      category,
      source: {
        name: 'OpenStreetMap / Overpass API',
        url: `https://www.openstreetmap.org/${element.type}/${element.id}`,
        license: 'Open Database License (ODbL)',
      },
      crops: [],
      prices: {},
      updatedAt: new Date().toISOString(),
      isMappedPlace: true,
    })
  }
  return [...locations.values()]
}

export async function getMappedMarkets(latitude, longitude, signal, forceRefresh = false) {
  validateCoordinates(latitude, longitude)
  const query = `[out:json][timeout:12];(nwr["amenity"="marketplace"]["name"](around:40000,${latitude},${longitude});nwr["shop"="wholesale"]["name"](around:40000,${latitude},${longitude}););out center tags 50;`
  const url = `${OVERPASS_URL}?data=${encodeURIComponent(query)}`
  const result = await fetchJsonResilient(url, {
    signal,
    label: 'Overpass API',
    timeoutMs: 15000,
    retries: 0,
    ttlMs: forceRefresh ? 0 : 15 * 60 * 1000,
    staleMs: 7 * 24 * 60 * 60 * 1000,
    minIntervalMs: 2000,
    rateKey: OVERPASS_URL,
    headers: { Accept: 'application/json' },
  })
  if (!Array.isArray(result.data.elements)) {
    throw new Error('Overpass API devolvió una respuesta inválida')
  }
  return {
    locations: normalizeElements(result.data.elements),
    status: result.status,
    warning: result.warning,
  }
}
