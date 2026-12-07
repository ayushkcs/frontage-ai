/**
 * Stage 1 — deterministic screening.
 *
 * Free, instant, and run over every discovered venue before a single image is
 * fetched. Its only job is to make sure the expensive stages never look at a
 * venue that was never going to qualify: a chain, a venue outside London, a
 * category with no pavement to dress.
 *
 * Chain detection is the known soft spot. Places exposes no "independent" flag,
 * so this combines a curated list of London multiples with a frequency signal
 * over the discovered pool itself — a name appearing at several addresses in one
 * sweep is a multiple regardless of whether we had heard of it. Both are
 * heuristics, and either one blocks the venue: a chain's frontage is decided
 * centrally, so a per-site pitch does not land. The matched signal is recorded
 * as the reason, so a wrong call is visible rather than silent.
 */
import { DISCOVERY, SCREENING } from '@/config/pipeline';
import { distanceMetres } from '@/lib/geo';
import type { Screening, ScreeningCheck, Venue } from '@/domain/types';

/** Counts how often each normalised venue name occurs across the discovered pool. */
export function nameFrequency(venues: readonly Venue[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const venue of venues) {
    const key = normaliseName(venue.name);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

export function screenVenue(venue: Venue, frequency: Map<string, number>): Screening {
  const checks: ScreeningCheck[] = [];
  const add = (check: ScreeningCheck) => checks.push(check);

  // Geography.
  const distanceKm = distanceMetres(venue.location, DISCOVERY.londonCentre) / 1000;
  add({
    id: 'in-london',
    label: 'Within London',
    passed: distanceKm * 1000 <= DISCOVERY.londonRadiusM,
    detail: `${distanceKm.toFixed(1)} km from Charing Cross`,
    blocking: true,
  });

  // Postcode — also what the deliverable has to print.
  add({
    id: 'postcode',
    label: 'Resolvable postcode',
    passed: venue.postcode !== null,
    detail: venue.postcode ?? 'no postcode in formatted address',
    blocking: true,
  });

  // Category.
  const types = new Set([venue.primaryType, ...venue.types].filter(Boolean) as string[]);
  const excluded = [...types].find((type) => SCREENING.excludedTypes.has(type));
  const eligible = [...types].find((type) => SCREENING.eligibleTypes.has(type));
  add({
    id: 'category',
    label: 'Street-facing category',
    passed: Boolean(eligible) && !excluded,
    detail: excluded ? `excluded type: ${excluded}` : (eligible ?? `no eligible type in ${[...types].slice(0, 3).join(', ')}`),
    blocking: true,
  });

  // Independence.
  const lower = venue.name.toLowerCase();
  const marker = SCREENING.chainMarkers.find((chain) => lower.includes(chain));
  const occurrences = frequency.get(normaliseName(venue.name)) ?? 1;
  const looksLikeChain = Boolean(marker) || occurrences >= SCREENING.duplicateNameThreshold;
  add({
    id: 'independent',
    label: 'Independent operator',
    passed: !looksLikeChain,
    detail: marker
      ? `matches known multiple "${marker}"`
      : occurrences >= SCREENING.duplicateNameThreshold
        ? `${occurrences} sites with this name in one sweep`
        : 'no chain signal',
    blocking: true,
  });

  // Listing quality — a proxy for the pin actually being where the shop is.
  const reviews = venue.reviewCount ?? 0;
  add({
    id: 'listing-quality',
    label: 'Established listing',
    passed: reviews >= SCREENING.minReviewCount,
    detail: `${reviews} reviews`,
    blocking: false,
  });

  add({
    id: 'website',
    label: 'Website on file',
    passed: venue.website !== null,
    detail: venue.website ? new URL(venue.website).hostname : 'none — no website fallback available',
    blocking: false,
  });

  const passed = checks.every((check) => !check.blocking || check.passed);
  return { passed, checks, priority: passed ? priorityOf(venue, checks) : 0 };
}

/**
 * Ranks survivors. Well-reviewed independents with a website are cheapest to
 * recover from if Street View fails, so they go first.
 */
function priorityOf(venue: Venue, checks: readonly ScreeningCheck[]): number {
  const reviews = venue.reviewCount ?? 0;
  const reviewScore = Math.min(1, Math.log10(reviews + 1) / 3);
  const ratingScore = venue.rating ? Math.min(1, Math.max(0, (venue.rating - 3.4) / 1.4)) : 0.4;
  const softSignals = checks.filter((check) => !check.blocking);
  const softScore = softSignals.length
    ? softSignals.filter((check) => check.passed).length / softSignals.length
    : 1;

  return Number((reviewScore * 0.4 + ratingScore * 0.35 + softScore * 0.25).toFixed(3));
}

function normaliseName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\b(london|cafe|coffee|restaurant|salon|the|and|ltd|limited)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
