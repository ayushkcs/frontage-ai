/**
 * Resolution recovery for Street View.
 *
 * The Street View Static API renders at most 640x640 per request, which is not
 * enough pixels to composite a product into convincingly. Rather than upscaling,
 * we buy the resolution back: several narrow-field-of-view captures of the same
 * panorama are each a rectilinear (gnomonic) projection of the same sphere, so
 * they can be resampled into one wider, denser rectilinear frame.
 *
 * For every pixel of the target frame we build its viewing ray, project that ray
 * into each source tile, and bilinearly sample whichever tile holds it furthest
 * from its own edge. Narrow tiles carry more pixels per degree than the frame we
 * are filling, so the result is genuine detail, not interpolation.
 *
 * World frame: x = east, y = up, z = north. Headings are compass degrees.
 */
import sharp from 'sharp';

type Vec3 = readonly [number, number, number];

interface Basis {
  readonly forward: Vec3;
  readonly right: Vec3;
  readonly up: Vec3;
}

export interface SourceTile {
  readonly bytes: Uint8Array;
  readonly heading: number;
  readonly pitch: number;
  readonly fov: number;
}

export interface FrameSpec {
  readonly heading: number;
  readonly pitch: number;
  readonly fov: number;
  readonly width: number;
  readonly height: number;
}

const toRad = (deg: number) => (deg * Math.PI) / 180;
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Camera basis for a compass heading and pitch. */
function basisFor(heading: number, pitch: number): Basis {
  const h = toRad(heading);
  const p = toRad(pitch);
  const forward: Vec3 = [Math.sin(h) * Math.cos(p), Math.sin(p), Math.cos(h) * Math.cos(p)];
  const right: Vec3 = [Math.cos(h), 0, -Math.sin(h)];
  const up: Vec3 = [
    forward[1] * right[2],
    forward[2] * right[0] - forward[0] * right[2],
    -forward[1] * right[0],
  ];
  return { forward, right, up };
}

/** Focal length in pixels for a given horizontal field of view. */
const focalFor = (widthPx: number, fovDeg: number) => widthPx / 2 / Math.tan(toRad(fovDeg) / 2);

interface DecodedTile {
  readonly data: Buffer;
  readonly size: number;
  readonly basis: Basis;
  readonly focal: number;
}

/**
 * Resamples `tiles` into a single rectilinear frame described by `spec`.
 * Returns JPEG bytes.
 */
export async function composeFrame(
  tiles: readonly SourceTile[],
  spec: FrameSpec,
): Promise<Uint8Array> {
  const decoded: DecodedTile[] = await Promise.all(
    tiles.map(async (tile) => {
      const { data, info } = await sharp(tile.bytes)
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      return {
        data,
        size: info.width,
        basis: basisFor(tile.heading, tile.pitch),
        focal: focalFor(info.width, tile.fov),
      };
    }),
  );

  const { width, height } = spec;
  const frameBasis = basisFor(spec.heading, spec.pitch);
  const frameFocal = focalFor(width, spec.fov);
  const out = Buffer.alloc(width * height * 3);

  for (let y = 0; y < height; y++) {
    const cy = height / 2 - (y + 0.5);
    for (let x = 0; x < width; x++) {
      const cx = x + 0.5 - width / 2;

      // Viewing ray for this output pixel, in world coordinates.
      const rx = cx * frameBasis.right[0] + cy * frameBasis.up[0] + frameFocal * frameBasis.forward[0];
      const ry = cx * frameBasis.right[1] + cy * frameBasis.up[1] + frameFocal * frameBasis.forward[1];
      const rz = cx * frameBasis.right[2] + cy * frameBasis.up[2] + frameFocal * frameBasis.forward[2];
      const ray: Vec3 = [rx, ry, rz];

      let best: DecodedTile | null = null;
      let bestSx = 0;
      let bestSy = 0;
      let bestEdgeDistance = -1;

      for (const tile of decoded) {
        const zc = dot(ray, tile.basis.forward);
        if (zc <= 0) continue;

        const scale = tile.focal / zc;
        const sx = tile.size / 2 + dot(ray, tile.basis.right) * scale;
        const sy = tile.size / 2 - dot(ray, tile.basis.up) * scale;
        if (sx < 0 || sy < 0 || sx > tile.size - 1 || sy > tile.size - 1) continue;

        // Prefer the tile where this sample sits furthest from the frame edge:
        // edges are where lens-corrected Street View tiles disagree most.
        const edgeDistance = Math.min(sx, sy, tile.size - 1 - sx, tile.size - 1 - sy);
        if (edgeDistance > bestEdgeDistance) {
          best = tile;
          bestSx = sx;
          bestSy = sy;
          bestEdgeDistance = edgeDistance;
        }
      }

      const target = (y * width + x) * 3;
      if (!best) continue; // Uncovered: leave black. Coverage is guaranteed by config.
      sampleBilinear(best, bestSx, bestSy, out, target);
    }
  }

  return new Uint8Array(
    await sharp(out, { raw: { width, height, channels: 3 } })
      .jpeg({ quality: 92, chromaSubsampling: '4:4:4' })
      .toBuffer(),
  );
}

function sampleBilinear(tile: DecodedTile, sx: number, sy: number, out: Buffer, target: number) {
  const x0 = Math.floor(sx);
  const y0 = Math.floor(sy);
  const fx = sx - x0;
  const fy = sy - y0;
  const x1 = Math.min(x0 + 1, tile.size - 1);
  const y1 = Math.min(y0 + 1, tile.size - 1);

  const i00 = (y0 * tile.size + x0) * 3;
  const i10 = (y0 * tile.size + x1) * 3;
  const i01 = (y1 * tile.size + x0) * 3;
  const i11 = (y1 * tile.size + x1) * 3;

  const w00 = (1 - fx) * (1 - fy);
  const w10 = fx * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w11 = fx * fy;

  for (let c = 0; c < 3; c++) {
    out[target + c] =
      tile.data[i00 + c]! * w00 +
      tile.data[i10 + c]! * w10 +
      tile.data[i01 + c]! * w01 +
      tile.data[i11 + c]! * w11;
  }
}
