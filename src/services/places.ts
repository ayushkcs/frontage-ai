/**
 * Google Places API (New) — the candidate source.
 *
 * Discovery deliberately fans out across named London cells rather than issuing
 * one city-wide query: a single `searchText` call is relevance-ranked and would
 * return the same handful of famous venues on every run, which is hand-picking
 * with extra steps.
 */
import { env } from '@/config/env';
import { DISCOVERY } from '@/config/pipeline';
import { getBytes, getJson, mapLimit, postJson } from '@/lib/http';
import { extractPostcode } from '@/lib/geo';
import type { Venue } from '@/domain/types';

const SEARCH_URL = 'https://places.googleapis.com/v1/places:searchText';

const FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.location',
  'places.businessStatus',
  'places.primaryType',
  'places.types',
  'places.websiteUri',
  'places.rating',
  'places.userRatingCount',
  'places.photos',
].join(',');

interface PlacesResponse {
  places?: Array<{
    id: string;
    displayName?: { text?: string };
    formattedAddress?: string;
    location?: { latitude: number; longitude: number };
    businessStatus?: string;
    primaryType?: string;
    types?: string[];
    websiteUri?: string;
    rating?: number;
    userRatingCount?: number;
    photos?: Array<{ name: string }>;
  }>;
}

export interface SearchCell {
  readonly name: string;
  readonly lat: number;
  readonly lng: number;
}

/** One text search, biased to a circle around a London cell. */
async function searchCell(cell: SearchCell, query: string): Promise<Venue[]> {
  const response = await postJson<PlacesResponse>(
    SEARCH_URL,
    {
      textQuery: `${query} in ${cell.name}, London`,
      maxResultCount: DISCOVERY.resultsPerQuery,
      languageCode: 'en',
      regionCode: 'GB',
      locationBias: {
        circle: {
          center: { latitude: cell.lat, longitude: cell.lng },
          radius: DISCOVERY.cellRadiusM,
        },
      },
    },
    {
      service: 'Google Places',
      headers: {
        'X-Goog-Api-Key': env().GOOGLE_MAPS_API_KEY,
        'X-Goog-FieldMask': FIELD_MASK,
      },
    },
  );

  return (response.places ?? [])
    .filter((p) => p.location && p.businessStatus === 'OPERATIONAL')
    .map((p) => toVenue(p));
}

function toVenue(p: NonNullable<PlacesResponse['places']>[number]): Venue {
  const address = p.formattedAddress ?? '';
  return {
    placeId: p.id,
    name: p.displayName?.text ?? 'Unnamed venue',
    address,
    postcode: extractPostcode(address),
    location: { lat: p.location!.latitude, lng: p.location!.longitude },
    primaryType: p.primaryType ?? null,
    types: p.types ?? [],
    website: p.websiteUri ?? null,
    rating: p.rating ?? null,
    reviewCount: p.userRatingCount ?? null,
    photoRefs: (p.photos ?? []).map((photo) => photo.name),
  };
}

/**
 * Runs every configured query against a rotating subset of London cells.
 * @param cellOffset rotates the starting cell so consecutive runs explore
 *        different parts of the city instead of re-deriving the same list.
 */
export async function discoverVenues(cellOffset = 0, cellCount = 4): Promise<Venue[]> {
  const cells = Array.from({ length: cellCount }, (_, i) => {
    const index = (cellOffset + i) % DISCOVERY.cells.length;
    return DISCOVERY.cells[index]!;
  });

  const jobs = cells.flatMap((cell) => DISCOVERY.queries.map((query) => ({ cell, query })));
  const batches = await mapLimit(jobs, 4, ({ cell, query }) =>
    searchCell(cell, query).catch(() => [] as Venue[]),
  );

  return dedupeByPlaceId(batches.flat());
}

function dedupeByPlaceId(venues: readonly Venue[]): Venue[] {
  const seen = new Map<string, Venue>();
  for (const venue of venues) if (!seen.has(venue.placeId)) seen.set(venue.placeId, venue);
  return [...seen.values()];
}

/**
 * Resolves a Places photo resource into actual bytes.
 * Used only as a fallback when Street View cannot frame the entrance.
 */
export async function fetchPlacePhoto(
  photoName: string,
  maxWidthPx = 1440,
): Promise<{ bytes: Uint8Array; attribution: string; sourceUrl: string }> {
  const metadataUrl =
    `https://places.googleapis.com/v1/${photoName}/media` +
    `?maxWidthPx=${maxWidthPx}&skipHttpRedirect=true&key=${env().GOOGLE_MAPS_API_KEY}`;

  const { photoUri } = await getJson<{ photoUri: string }>(metadataUrl, {
    service: 'Google Places Photo',
  });

  const { bytes } = await getBytes(photoUri, { service: 'Google Places Photo CDN' });
  return {
    bytes,
    attribution: 'Photo via Google Places — contributor retains copyright',
    sourceUrl: photoUri.split('?')[0] ?? photoUri,
  };
}
