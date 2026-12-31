import { normaliseCity } from '../features/onboarding/model.ts';

export type PlaceKind = 'state' | 'city' | 'neighbourhood';

export type PlaceSuggestion = {
  id: string;
  label: string;
  subtitle: string;
  state?: string;
  city?: string;
  neighbourhood?: string;
};

type PhotonProperties = {
  osm_type?: string;
  osm_id?: number;
  name?: string;
  city?: string;
  county?: string;
  state?: string;
  country?: string;
};

type PhotonResponse = {
  features?: { properties?: PhotonProperties }[];
};

type NominatimItem = {
  place_id?: number;
  osm_type?: string;
  osm_id?: number;
  category?: string;
  type?: string;
  addresstype?: string;
  name?: string;
  display_name?: string;
  address?: {
    state?: string;
    province?: string;
    region?: string;
    city?: string;
    town?: string;
    village?: string;
    municipality?: string;
    suburb?: string;
    neighbourhood?: string;
    quarter?: string;
    locality?: string;
    hamlet?: string;
    county?: string;
    state_district?: string;
    country?: string;
  };
};

const blockedPattern = /[#@/\\,\n]|\d{4,}|\b(flat|apt|apartment|house|unit|door|plot)\s*\d/i;

const commonCityTypos: Record<string, string> = {
  banglore: 'Bengaluru',
  benglore: 'Bengaluru',
  bengalooru: 'Bengaluru',
  bangaluru: 'Bengaluru',
  bangalore: 'Bengaluru',
  bengaluru: 'Bengaluru',
};

function expandQueryAlias(kind: PlaceKind, raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (kind === 'city') {
    const alias = commonCityTypos[cleaned.toLowerCase()];
    if (alias) return alias;
  }
  return cleaned;
}

function cleanAreaName(raw: string | undefined): string {
  if (!raw) return '';
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (cleaned.length < 2 || cleaned.length > 64 || !/\p{L}/u.test(cleaned)) return '';
  if (blockedPattern.test(cleaned)) return '';
  return cleaned;
}

function stripCountySuffix(county: string): string {
  return county
    .replace(/\s+(urban|rural|east|west|north|south|central|district|mandal|taluk|taluka)$/i, '')
    .trim();
}

function resolveCity(direct: string | undefined, county: string | undefined): string {
  const primary = cleanAreaName(direct);
  if (primary) return normaliseCity(primary);
  const rawCounty = cleanAreaName(county);
  if (!rawCounty) return '';
  const candidate = cleanAreaName(stripCountySuffix(rawCounty));
  return candidate ? normaliseCity(candidate) : '';
}

function encodeQuery(entries: [string, string][]): string {
  // Pure encodeURIComponent avoids React Native/Hermes URLSearchParams limitations.
  return entries.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
}

export function mapPhotonFeatures(response: PhotonResponse, kind: PlaceKind): PlaceSuggestion[] {
  const features = response.features ?? [];
  const seen = new Set<string>();
  const results: PlaceSuggestion[] = [];

  for (const feature of features) {
    const props = feature.properties;
    if (!props) continue;
    const rawName = cleanAreaName(props.name);
    if (!rawName) continue;

    const state = cleanAreaName(props.state);
    const country = cleanAreaName(props.country);

    let suggestion: PlaceSuggestion;
    if (kind === 'state') {
      suggestion = {
        id: `${props.osm_type ?? 'p'}-${props.osm_id ?? rawName}`,
        label: rawName,
        subtitle: country || 'State / region',
        state: rawName,
      };
    } else if (kind === 'city') {
      const city = normaliseCity(rawName);
      suggestion = {
        id: `${props.osm_type ?? 'p'}-${props.osm_id ?? city}`,
        label: city,
        subtitle: [state, country].filter(Boolean).join(', ') || 'City / town',
        city,
        state: state || undefined,
      };
    } else {
      const city = resolveCity(props.city, props.county);
      suggestion = {
        id: `${props.osm_type ?? 'p'}-${props.osm_id ?? rawName}`,
        label: rawName,
        subtitle: [city, state, country].filter(Boolean).join(', ') || 'Neighbourhood',
        neighbourhood: rawName,
        city: city || undefined,
        state: state || undefined,
      };
    }

    const dedupeKey = `${suggestion.label}|${suggestion.city ?? ''}|${suggestion.state ?? ''}|${country}`.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    results.push(suggestion);
    if (results.length >= 6) break;
  }
  return results;
}

export function mapNominatimResults(items: NominatimItem[], kind: PlaceKind): PlaceSuggestion[] {
  const seen = new Set<string>();
  const results: PlaceSuggestion[] = [];

  for (const item of items) {
    const addr = item.address ?? {};
    const country = cleanAreaName(addr.country);
    const state = cleanAreaName(addr.state ?? addr.province ?? addr.region);
    const itemName = cleanAreaName(item.name);

    let suggestion: PlaceSuggestion | null = null;
    if (kind === 'state') {
      const allowed = ['state', 'province', 'region'];
      if (item.addresstype && !allowed.includes(item.addresstype)) continue;
      const label = state || itemName;
      if (!label) continue;
      suggestion = {
        id: `n-${item.place_id ?? label}`,
        label,
        subtitle: country || 'State / region',
        state: label,
      };
    } else if (kind === 'city') {
      const allowed = ['city', 'town', 'municipality', 'village', 'administrative', 'county'];
      if (item.addresstype && !allowed.includes(item.addresstype)) continue;
      const rawCity =
        item.addresstype === 'city' || item.addresstype === 'town'
          ? itemName || addr.city || addr.town
          : addr.city || addr.town || addr.municipality || itemName;
      const city = resolveCity(rawCity, addr.county);
      if (!city) continue;
      suggestion = {
        id: `n-${item.place_id ?? city}`,
        label: city,
        subtitle: [state, country].filter(Boolean).join(', ') || 'City / town',
        city,
        state: state || undefined,
      };
    } else {
      const hood = cleanAreaName(
        addr.suburb ??
          addr.neighbourhood ??
          addr.quarter ??
          addr.locality ??
          addr.hamlet ??
          itemName,
      );
      if (!hood) continue;
      const city = resolveCity(
        addr.city ?? addr.town ?? addr.municipality ?? addr.village,
        addr.state_district ?? addr.county,
      );
      suggestion = {
        id: `n-${item.place_id ?? hood}`,
        label: hood,
        subtitle: [city, state, country].filter(Boolean).join(', ') || 'Neighbourhood',
        neighbourhood: hood,
        city: city || undefined,
        state: state || undefined,
      };
    }

    const dedupeKey = `${suggestion.label}|${suggestion.city ?? ''}|${suggestion.state ?? ''}|${country}`.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    results.push(suggestion);
    if (results.length >= 6) break;
  }
  return results;
}

const cache = new Map<string, PlaceSuggestion[]>();
let lastNominatimAt = 0;

function nativeHeaders(): Record<string, string> | undefined {
  // Web browsers forbid overriding User-Agent; native React Native clients should identify themselves.
  if (typeof navigator !== 'undefined' && navigator.product === 'ReactNative') {
    return { 'User-Agent': 'StreetRootsApp/0.1 (place-autocomplete)' };
  }
  return undefined;
}

async function fetchNominatim(
  kind: PlaceKind,
  fullQuery: string,
  signal?: AbortSignal,
): Promise<PlaceSuggestion[]> {
  const wait = lastNominatimAt + 1000 - Date.now();
  if (wait > 0) {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, wait);
      signal?.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          reject(new Error('Aborted'));
        },
        { once: true },
      );
    });
  }
  lastNominatimAt = Date.now();
  const query = encodeQuery([
    ['q', fullQuery],
    ['format', 'jsonv2'],
    ['addressdetails', '1'],
    ['accept-language', 'en'],
    ['limit', '8'],
  ]);
  const response = await fetch(`https://nominatim.openstreetmap.org/search?${query}`, {
    signal,
    headers: nativeHeaders(),
  });
  if (!response.ok) throw new Error('Nominatim search failed');
  const data = (await response.json()) as NominatimItem[];
  return mapNominatimResults(Array.isArray(data) ? data : [], kind);
}

async function fetchPhoton(
  kind: PlaceKind,
  fullQuery: string,
  signal?: AbortSignal,
): Promise<PlaceSuggestion[]> {
  const tags =
    kind === 'state'
      ? ['place:state']
      : kind === 'city'
        ? ['place:city', 'place:town']
        : ['place:suburb', 'place:neighbourhood', 'place:locality', 'place:quarter', 'place:village', 'place:town'];
  const entries: [string, string][] = [
    ['q', fullQuery],
    ['limit', '8'],
    ['lang', 'en'],
    ...tags.map((tag): [string, string] => ['osm_tag', tag]),
  ];
  const response = await fetch(`https://photon.komoot.io/api/?${encodeQuery(entries)}`, {
    signal,
  });
  if (!response.ok) throw new Error('Photon search failed');
  const data = (await response.json()) as PhotonResponse;
  return mapPhotonFeatures(data, kind);
}

export async function searchPlaces(input: {
  kind: PlaceKind;
  query: string;
  cityContext?: string;
  stateContext?: string;
  signal?: AbortSignal;
}): Promise<PlaceSuggestion[]> {
  const trimmed = expandQueryAlias(input.kind, input.query);
  if (trimmed.length < 2) return [];

  const parts = [trimmed];
  if (input.kind === 'neighbourhood') {
    if (input.cityContext?.trim()) parts.push(normaliseCity(input.cityContext));
    if (input.stateContext?.trim()) parts.push(input.stateContext.trim());
  } else if (input.kind === 'city' && input.stateContext?.trim()) {
    parts.push(input.stateContext.trim());
  }
  const fullQuery = parts.join(' ');
  const cacheKey = `${input.kind}|${fullQuery.toLowerCase()}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  // Privacy: sends only the typed area/city/state query; never GPS or personal details.
  // Uses pure encodeURIComponent (Hermes-safe) and tries Nominatim first, falling back to Photon.
  let mapped: PlaceSuggestion[];
  try {
    mapped = await fetchNominatim(input.kind, fullQuery, input.signal);
  } catch (err) {
    if (input.signal?.aborted) throw err;
    mapped = await fetchPhoton(input.kind, fullQuery, input.signal);
  }
  if (mapped.length > 0) cache.set(cacheKey, mapped);
  return mapped;
}
