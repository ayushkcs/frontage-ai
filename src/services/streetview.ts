/**
 * Google Street View — primary frontage source.
 *
 * Two distinct jobs, deliberately separated by cost:
 *   1. `sweepFramings` takes cheap 640px probes to decide *where* to point.
 *   2. `renderFrontage` spends six requests re-rendering only the winner at
 *      working resolution.
 *
 * Nothing here decides whether an image is good — that judgement lives in the
 * vision service. This module only produces well-specified pixels.
 */
import { env } from '@/config/env';
import { CAPTURE } from '@/config/pipeline';
import { bearingDegrees, distanceMetres, normaliseHeading, offsetPoint } from '@/lib/geo';
import { getBytes, getJson, mapLimit } from '@/lib/http';
import { composeFrame, type SourceTile } from '@/services/panorama';
import type { CameraPose, LatLng, Provenance } from '@/domain/types';

const METADATA_URL = 'https://maps.googleapis.com/maps/api/streetview/metadata';
const IMAGE_URL = 'https://maps.googleapis.com/maps/api/streetview';

export interface PanoramaInfo {
  readonly panoId: string;
  readonly location: LatLng;
  readonly date: string | null;
  readonly copyright: string;
  /** Distance from the venue to the camera, in metres. */
  readonly distanceM: number;
  /** Compass heading from the camera towards the venue. */
  readonly bearingToVenue: number;
}

interface MetadataResponse {
  status: string;
  pano_id?: string;
  date?: string;
  copyright?: string;
  location?: { lat: number; lng: number };
}

/**
 * Google's own capture carries a Google copyright line. Everything else in the
 * pool — user photo spheres, and the "Trusted Photographer" business tours that
 * are shot *inside* a venue — is attributed to the contributor.
 */
const OFFICIAL_COVERAGE = /google/i;

/**
 * Finds the official outdoor panorama nearest to a venue.
 *
 * Two filters, and both are load-bearing. `source=outdoor` drops arbitrarily
 * positioned user photo spheres. The copyright check drops Google Business
 * Virtual Tours, which `source=outdoor` does *not* exclude: they are indexed at
 * the venue's own coordinates and are photographed from inside the premises
 * looking in. One reached the compositor during testing — a plant-based cafe
 * rendered from its own dining room, with no pavement in the frame at all —
 * and neither the framing model nor the qualification model caught it, because
 * an interior doorway genuinely does look like a doorway.
 *
 * Rejecting here is also the cleaner answer on rights: official coverage sits
 * under the Maps Platform terms, whereas a contributor's tour does not.
 */
export async function findPanorama(venue: LatLng, radiusM = 45): Promise<PanoramaInfo | null> {
  const url =
    `${METADATA_URL}?location=${venue.lat},${venue.lng}` +
    `&radius=${radiusM}&source=outdoor&key=${env().GOOGLE_MAPS_API_KEY}`;

  const data = await getJson<MetadataResponse>(url, { service: 'Street View metadata' });
  if (data.status !== 'OK' || !data.pano_id || !data.location) return null;
  if (!OFFICIAL_COVERAGE.test(data.copyright ?? '')) return null;

  const location = { lat: data.location.lat, lng: data.location.lng };
  return {
    panoId: data.pano_id,
    location,
    date: data.date ?? null,
    copyright: data.copyright ?? '© Google',
    distanceM: distanceMetres(location, venue),
    bearingToVenue: bearingDegrees(location, venue),
  };
}

/**
 * Falls back to a panorama a short way along the street.
 *
 * When the nearest camera is directly outside the door the frontage fills the
 * frame at an extreme angle; stepping back perpendicular to the sightline
 * usually recovers a square-on view of the whole shopfront.
 */
export async function findRetreatPanorama(
  venue: LatLng,
  from: PanoramaInfo,
): Promise<PanoramaInfo | null> {
  const along = normaliseHeading(from.bearingToVenue + 90);
  const probes = [
    offsetPoint(from.location, along, CAPTURE.retreatMetres),
    offsetPoint(from.location, normaliseHeading(along + 180), CAPTURE.retreatMetres),
  ];

  for (const probe of probes) {
    const pano = await findPanorama(probe, 18);
    if (pano && pano.panoId !== from.panoId && pano.distanceM <= CAPTURE.maxPanoDistanceM) {
      return pano;
    }
  }
  return null;
}

/** One 640px rectilinear capture from a specific panorama. */
export async function fetchTile(panoId: string, pose: CameraPose): Promise<Uint8Array> {
  const url =
    `${IMAGE_URL}?pano=${encodeURIComponent(panoId)}` +
    `&size=${CAPTURE.tilePx}x${CAPTURE.tilePx}` +
    `&heading=${pose.heading.toFixed(2)}&pitch=${pose.pitch.toFixed(2)}&fov=${pose.fov.toFixed(2)}` +
    `&return_error_code=true&key=${env().GOOGLE_MAPS_API_KEY}`;

  const { bytes } = await getBytes(url, { service: 'Street View image' });
  return bytes;
}

export interface SweepProbe {
  readonly camera: CameraPose;
  readonly bytes: Uint8Array;
}

/**
 * Probes a small arc centred on the bearing to the venue.
 *
 * The bearing is only an estimate: Places pins a venue at its building centroid,
 * not its door, and the camera sits in the carriageway. A three-point sweep
 * covers the resulting error without the cost of a full 360 scan.
 */
export async function sweepFramings(pano: PanoramaInfo): Promise<SweepProbe[]> {
  const poses: CameraPose[] = CAPTURE.sweepOffsets.map((offset) => ({
    heading: normaliseHeading(pano.bearingToVenue + offset),
    pitch: CAPTURE.sweepPitch,
    fov: CAPTURE.sweepFov,
  }));

  const probes = await mapLimit(poses, 3, async (camera) => {
    try {
      return { camera, bytes: await fetchTile(pano.panoId, camera) };
    } catch {
      return null;
    }
  });

  return probes.filter((probe): probe is SweepProbe => probe !== null);
}

/**
 * Re-renders the chosen framing at working resolution by resampling a grid of
 * narrow-FOV tiles. See `panorama.ts` for the projection maths.
 */
/**
 * Field of view that frames a fixed width of street, given how far away the
 * camera is. Clamped so a camera almost on top of the venue does not produce a
 * fisheye, and one far across a junction does not produce a telephoto crop.
 */
export function frameFovFor(distanceM: number): number {
  const { targetFrontageM, fovRange } = CAPTURE.render;
  const radians = 2 * Math.atan(targetFrontageM / 2 / Math.max(6, distanceM));
  const degrees = (radians * 180) / Math.PI;
  return Math.min(fovRange.max, Math.max(fovRange.min, degrees));
}

/**
 * Tile grid for a given frame field of view.
 *
 * Tile width is 44% of the frame's, which is the largest value at which a
 * 640 px tile still carries more pixels per degree than the 1440 px frame it
 * fills — so every output pixel is sampled rather than interpolated upward.
 * Offsets are then the minimum that cover the frame with overlap at the seams.
 */
function tileGrid(frameFov: number, aspect: number): Array<{ heading: number; pitch: number; fov: number }> {
  const tileFov = frameFov * 0.44;
  const headingOffset = frameFov / 3;
  const verticalFov = (2 * Math.atan(Math.tan((frameFov * Math.PI) / 360) / aspect) * 180) / Math.PI;
  const pitchOffset = Math.max(6, verticalFov / 2 - tileFov / 3);

  return [-pitchOffset, pitchOffset].flatMap((pitch) =>
    [-headingOffset, 0, headingOffset].map((heading) => ({ heading, pitch, fov: tileFov })),
  );
}

export async function renderFrontage(
  pano: PanoramaInfo,
  camera: CameraPose,
): Promise<{ bytes: Uint8Array; width: number; height: number; camera: CameraPose }> {
  const { render } = CAPTURE;
  const frameFov = frameFovFor(pano.distanceM);
  const grid = tileGrid(frameFov, render.width / render.height);

  const poses: CameraPose[] = grid.map((tile) => ({
    heading: normaliseHeading(camera.heading + tile.heading),
    pitch: camera.pitch + tile.pitch,
    fov: tile.fov,
  }));

  const tiles = await mapLimit(poses, 6, async (pose): Promise<SourceTile | null> => {
    try {
      return { bytes: await fetchTile(pano.panoId, pose), ...pose };
    } catch {
      return null;
    }
  });

  const usable = tiles.filter((tile): tile is SourceTile => tile !== null);
  if (usable.length < poses.length / 2) {
    throw new Error('Street View returned too few tiles to render a frontage');
  }

  const frameCamera: CameraPose = { ...camera, fov: Number(frameFov.toFixed(1)) };
  const bytes = await composeFrame(usable, {
    heading: frameCamera.heading,
    pitch: frameCamera.pitch,
    fov: frameFov,
    width: render.width,
    height: render.height,
  });

  return { bytes, width: render.width, height: render.height, camera: frameCamera };
}

export function streetViewProvenance(pano: PanoramaInfo, camera: CameraPose): Provenance {
  return {
    source: 'street-view',
    capturedAt: new Date().toISOString(),
    attribution: `Imagery ${pano.copyright}`,
    panoId: pano.panoId,
    panoDate: pano.date ?? undefined,
    panoLocation: pano.location,
    camera,
    licenceNote:
      'Google Maps Platform imagery. Retained transiently for internal evaluation. ' +
      'External distribution requires Google Maps Platform terms review and attribution.',
  };
}
