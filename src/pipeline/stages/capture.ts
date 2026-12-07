/**
 * Stage 3 — get a usable photograph of this venue's actual entrance.
 *
 * Source hierarchy, in cost and reliability order:
 *   1. Street View, swept and re-rendered. Known geometry, known licence,
 *      and the only source that guarantees the pixels are of *this* address.
 *   2. Google Business photos. Right venue, unknown framing, contributor
 *      copyright.
 *   3. The venue's own website. Right venue, often marketing photography.
 *
 * The budget is deliberately shallow: one sweep, one retreat, one fallback
 * chain. A venue that resists three attempts is cheaper to drop than to chase —
 * at five thousand venues a week the pipeline's job is throughput, and the
 * expensive failure mode is a beautiful render of the wrong building.
 */
import { CAPTURE, LIMITS, THRESHOLDS } from '@/config/pipeline';
import { normaliseHeading } from '@/lib/geo';
import { mapLimit } from '@/lib/http';
import { fetchPlacePhoto } from '@/services/places';
import { fetchWebsiteImages } from '@/services/website';
import {
  findPanorama,
  findRetreatPanorama,
  renderFrontage,
  streetViewProvenance,
  sweepFramings,
  type PanoramaInfo,
} from '@/services/streetview';
import { pickExterior, selectFraming } from '@/services/vision';
import { dataUrl, dimensions, toJpeg } from '@/services/imaging';
import type { CapturedImage, FramingCandidate, Venue } from '@/domain/types';

export interface CaptureSuccess {
  readonly ok: true;
  readonly image: CapturedImage;
  readonly candidates: readonly FramingCandidate[];
  readonly panorama: PanoramaInfo | null;
}

export interface CaptureFailure {
  readonly ok: false;
  readonly reason: string;
  readonly candidates: readonly FramingCandidate[];
}

export type CaptureResult = CaptureSuccess | CaptureFailure;

export async function captureFrontage(venue: Venue): Promise<CaptureResult> {
  const attempts: FramingCandidate[] = [];

  const streetView = await tryStreetView(venue, attempts);
  if (streetView) return { ok: true, ...streetView, candidates: attempts };

  const placePhoto = await tryPlacePhotos(venue);
  if (placePhoto) return { ok: true, image: placePhoto, panorama: null, candidates: attempts };

  const websitePhoto = await tryWebsite(venue);
  if (websitePhoto) return { ok: true, image: websitePhoto, panorama: null, candidates: attempts };

  return {
    ok: false,
    reason: attempts.length
      ? 'Street View could not frame the entrance and no fallback imagery was usable'
      : 'No Street View coverage and no fallback imagery available',
    candidates: attempts,
  };
}

// ── 1. Street View ───────────────────────────────────────────────────────────

async function tryStreetView(
  venue: Venue,
  attempts: FramingCandidate[],
): Promise<{ image: CapturedImage; panorama: PanoramaInfo } | null> {
  let next = await findPanorama(venue.location);

  // A camera parked directly outside the door looks through the glass at the
  // shop interior. Step along the street before spending the first sweep.
  if (next && next.distanceM < CAPTURE.minPanoDistanceM) {
    const stepped = await findRetreatPanorama(venue.location, next);
    if (stepped && stepped.distanceM >= CAPTURE.minPanoDistanceM) next = stepped;
  }

  for (let round = 0; round < 2 && next !== null; round++) {
    const panorama: PanoramaInfo = next;
    if (panorama.distanceM > CAPTURE.maxPanoDistanceM) break;

    const probes = await sweepFramings(panorama);
    if (probes.length === 0) break;

    const selection = await selectFraming(
      venue,
      probes.map((probe) => ({ bytes: probe.bytes, heading: probe.camera.heading })),
    );

    const thumbnails = await mapLimit(probes, 3, (probe) => toJpeg(probe.bytes, 320, 70));
    for (const [index, probe] of probes.entries()) {
      const verdict = selection.candidates.find((candidate) => candidate.index === index);
      attempts.push({
        camera: probe.camera,
        thumbnail: dataUrl(thumbnails[index]!),
        score: verdict?.score ?? 0,
        entranceVisible: verdict?.entranceVisible ?? false,
        verdict: verdict?.verdict ?? 'not evaluated',
      });
    }

    const best = probes[selection.bestIndex];
    const bestScore = selection.candidates.find((c) => c.index === selection.bestIndex)?.score ?? 0;

    if (best && selection.bestIndex >= 0 && bestScore >= THRESHOLDS.framing) {
      // The model may have found the entrance off-centre; rotate before rendering.
      const corrected = {
        ...best.camera,
        heading: normaliseHeading(best.camera.heading + selection.headingCorrectionDeg),
      };
      const rendered = await renderFrontage(panorama, corrected);
      return {
        panorama,
        image: {
          bytes: rendered.bytes,
          width: rendered.width,
          height: rendered.height,
          source: 'street-view',
          provenance: streetViewProvenance(panorama, rendered.camera),
        },
      };
    }

    // The camera is in the wrong place rather than pointing the wrong way.
    next = round === 0 ? await findRetreatPanorama(venue.location, panorama) : null;
  }

  return null;
}

// ── 2. Google Business photos ────────────────────────────────────────────────

async function tryPlacePhotos(venue: Venue): Promise<CapturedImage | null> {
  const refs = venue.photoRefs.slice(0, CAPTURE.maxPlacePhotos);
  if (refs.length === 0) return null;

  const loaded = await mapLimit(refs, LIMITS.concurrency.places, async (ref) => {
    try {
      return await fetchPlacePhoto(ref);
    } catch {
      return null;
    }
  });

  const photos = loaded.filter((photo): photo is NonNullable<typeof photo> => photo !== null);
  if (photos.length === 0) return null;

  const normalised = await mapLimit(photos, 3, (photo) => toJpeg(photo.bytes, 1440));
  const pick = await pickExterior(venue, normalised);
  const chosen = pick.bestIndex >= 0 ? normalised[pick.bestIndex] : undefined;
  if (!chosen) return null;

  const size = await dimensions(chosen);
  const meta = photos[pick.bestIndex]!;
  return {
    bytes: chosen,
    width: size.width,
    height: size.height,
    source: 'place-photo',
    provenance: {
      source: 'place-photo',
      capturedAt: new Date().toISOString(),
      attribution: meta.attribution,
      sourceUrl: meta.sourceUrl,
      licenceNote:
        'Google Business Profile photo. Contributor retains copyright; redistribution ' +
        'outside the Places API terms requires separate permission.',
    },
  };
}

// ── 3. Venue website ─────────────────────────────────────────────────────────

async function tryWebsite(venue: Venue): Promise<CapturedImage | null> {
  if (!venue.website) return null;

  const images = await fetchWebsiteImages(venue.website).catch(() => []);
  if (images.length === 0) return null;

  const normalised = await mapLimit(images, 3, (image) => toJpeg(image.bytes, 1440));
  const pick = await pickExterior(venue, normalised);
  const chosen = pick.bestIndex >= 0 ? normalised[pick.bestIndex] : undefined;
  if (!chosen) return null;

  const size = await dimensions(chosen);
  return {
    bytes: chosen,
    width: size.width,
    height: size.height,
    source: 'website',
    provenance: {
      source: 'website',
      capturedAt: new Date().toISOString(),
      attribution: `Published by the venue at ${new URL(venue.website).hostname}`,
      sourceUrl: images[pick.bestIndex]?.sourceUrl,
      licenceNote:
        'Publicly published by the venue. Publication is not a commercial licence; ' +
        'permission is required before external use.',
    },
  };
}
