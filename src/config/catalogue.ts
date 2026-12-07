/**
 * The client's actual product range.
 *
 * Deliberately no dimensions. The brief supplies three photographs and no spec
 * sheet, so any millimetre figure here would be a guess dressed up as data —
 * and an earlier version of this file did exactly that, then fed the invented
 * numbers to the compositor as if they were measurements. Scale is now the
 * image model's job, judged against the doorway it can see in the photograph.
 *
 * What does matter is identity: `form` and `visualSignature` are what keep the
 * model reproducing this product rather than a generic flowerpot.
 */
import type { Product } from '@/domain/types';

export const CATALOGUE: readonly Product[] = [
  {
    id: 'noir-cylinder',
    name: 'Noir Cylinder',
    material: 'Matte black fibreglass composite',
    referenceImage: '/products/noir-cylinder.jpg',
    photo: '/catalogue/noir-cylinder.jpg',
    form:
      'a true cylinder — circular in plan, with perfectly straight vertical sides of constant ' +
      'diameter from base to rim. It does not taper, it has no lip, foot, rolled edge or waist, ' +
      'and it is not an urn, a goblet or a flowerpot',
    /** How the model should be told to describe the product so it stays faithful. */
    visualSignature:
      'a seamless matte black cylindrical planter with a perfectly round flat rim and no visible ' +
      'fixings, filled with a dense layered mix of broad ribbed hosta leaves, large palmate ' +
      'cream-variegated fatsia foliage and fine arching grasses spilling slightly over the rim',
  },
  {
    id: 'corten-cube',
    name: 'Corten Cube',
    material: 'Weathered Corten steel, sealed',
    referenceImage: '/products/corten-cube.jpg',
    photo: '/catalogue/corten-cube.jpg',
    form:
      'two square-section boxes standing side by side and touching — a tall one and a lower one, ' +
      'each with four flat faces meeting at sharp vertical corners and a flat uncapped rim. ' +
      'Neither is round, tapered or sloped',
    visualSignature:
      'a two-tier Corten steel set: a tall square column with a flat unadorned rim and a mottled ' +
      'orange-brown weathered patina, carrying a single fan-leaved Trachycarpus palm, with a ' +
      'lower square box of the same patina butted against its right side holding dense red ' +
      'celosia, variegated croton and fern',
  },
  {
    id: 'alabaster-tapered',
    name: 'Alabaster Tapered',
    material: 'Matte white powder-coated aluminium',
    referenceImage: '/products/alabaster-tapered.jpg',
    photo: '/catalogue/alabaster-tapered.jpg',
    form:
      'a square-section box that tapers inwards towards the base — four flat faces meeting at ' +
      'sharp vertical corners, wider at the rim than at the foot, with a flat square opening. ' +
      'It is emphatically not round, not conical, not a plant pot: every edge is straight and ' +
      'every corner is a crisp vertical line',
    visualSignature:
      'a matte chalk-white tapered rectangular planter, slightly wider at the top than at the ' +
      'base, with crisp flat faces, sharp edges and no ornament, fixings or visible drainage, ' +
      'planted with a loose informal mix of magenta and pink flowers among mid-green foliage',
  },
] as const;

export function productById(id: string): Product {
  const found = CATALOGUE.find((p) => p.id === id);
  if (!found) throw new Error(`Unknown product: ${id}`);
  return found;
}
