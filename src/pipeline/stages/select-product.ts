/**
 * Choose which of the client's three products to pitch.
 *
 * The client sells a range, so the system should propose the item that suits
 * the frontage rather than always reaching for the same one. The rule is
 * deterministic and reads off two signals that need no model call: the tonal
 * value of the shopfront, and the venue's own category.
 *
 * Contrast is the strongest visual argument, so finish is decided first. The
 * tall two-tier Corten set is reserved for hospitality frontages, because a
 * 1.9 m palm column on a salon doorway reads as clutter rather than an upgrade.
 */
import { productById } from '@/config/catalogue';
import type { Product, Venue } from '@/domain/types';
import { meanLuminance } from '@/services/imaging';

export interface ProductChoice {
  readonly product: Product;
  readonly reason: string;
}

/** Below this the shopfront is dark or heritage-painted and needs a light vessel. */
const DARK_FACADE = 95;

/** Venue categories whose frontages can carry a tall vertical accent. */
const HOSPITALITY = /restaurant|bar|pub|brasserie|bistro|wine|brunch|pizzeria/i;

export async function selectProduct(venue: Venue, frontage: Uint8Array): Promise<ProductChoice> {
  // Sample the fascia band, not the sky or the road.
  const luminance = Math.round(
    await meanLuminance(frontage, { x: 0.15, y: 0.25, width: 0.7, height: 0.4 }),
  );

  if (luminance < DARK_FACADE) {
    return {
      product: productById('alabaster-tapered'),
      reason:
        `Shopfront reads dark at mean luminance ${luminance}/255, so the matte white vessel ` +
        'carries the most contrast against it.',
    };
  }

  if (HOSPITALITY.test([venue.primaryType, ...venue.types].join(' '))) {
    return {
      product: productById('corten-cube'),
      reason:
        `Hospitality frontage at mean luminance ${luminance}/255: the two-tier Corten set reads ` +
        'from across the street and suits a restaurant entrance.',
    };
  }

  return {
    product: productById('noir-cylinder'),
    reason:
      `Pale frontage at mean luminance ${luminance}/255; the matte black cylinder is the ` +
      'versatile default and reads cleanly against light stone.',
  };
}
