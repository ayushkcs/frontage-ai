/** Pixel-level operations. No network, no models — just sharp. */
import sharp from 'sharp';
import type { SceneChange } from '@/domain/types';

export interface Dimensions {
  readonly width: number;
  readonly height: number;
}

export async function dimensions(bytes: Uint8Array): Promise<Dimensions> {
  const meta = await sharp(bytes).metadata();
  return { width: meta.width ?? 0, height: meta.height ?? 0 };
}

/** Normalises anything to JPEG, optionally capped to a width. */
export async function toJpeg(bytes: Uint8Array, maxWidth?: number, quality = 88): Promise<Uint8Array> {
  let pipeline = sharp(bytes).rotate();
  if (maxWidth) pipeline = pipeline.resize({ width: maxWidth, withoutEnlargement: true });
  return new Uint8Array(await pipeline.jpeg({ quality, mozjpeg: true }).toBuffer());
}

/**
 * Restores a generated frame to the exact pixel dimensions of its source.
 *
 * The image model returns the nearest aspect ratio it supports at its own
 * resolution — a 1200x1200 frontage comes back 1024x1024, a 1280x853 one comes
 * back 1264x848. Those are the same picture at a different size, but a
 * before/after comparison that overlays them needs them to agree exactly, or
 * the two layers drift against each other as the handle moves. This is a
 * resize, not a retouch: no pixel content is altered.
 */
export async function conformTo(bytes: Uint8Array, size: Dimensions): Promise<Uint8Array> {
  const current = await dimensions(bytes);
  if (current.width === size.width && current.height === size.height) return bytes;

  return new Uint8Array(
    await sharp(bytes)
      .resize({ width: size.width, height: size.height, fit: 'fill', kernel: 'lanczos3' })
      .jpeg({ quality: 94, chromaSubsampling: '4:4:4' })
      .toBuffer(),
  );
}

export function dataUrl(bytes: Uint8Array, mediaType = 'image/jpeg'): string {
  return `data:${mediaType};base64,${Buffer.from(bytes).toString('base64')}`;
}

/** Mean perceived luminance (0–255) of a region, used to match product finish to the shopfront. */
export async function meanLuminance(
  bytes: Uint8Array,
  region?: { x: number; y: number; width: number; height: number },
): Promise<number> {
  let pipeline = sharp(bytes);
  if (region) {
    const meta = await sharp(bytes).metadata();
    const width = meta.width ?? 0;
    const height = meta.height ?? 0;
    pipeline = pipeline.extract({
      left: Math.max(0, Math.round(region.x * width)),
      top: Math.max(0, Math.round(region.y * height)),
      width: Math.max(1, Math.round(region.width * width)),
      height: Math.max(1, Math.round(region.height * height)),
    });
  }
  const { channels } = await pipeline.removeAlpha().stats();
  const [r, g, b] = channels;
  if (!r || !g || !b) return 128;
  return 0.2126 * r.mean + 0.7152 * g.mean + 0.0722 * b.mean;
}

/** Rows above this fraction of the frame are treated as building rather than ground. */
const UPPER_BAND = 0.45;

/** Analysis resolution. Structure survives the reduction; codec noise does not. */
const ANALYSIS = { width: 480, height: 320 } as const;

/**
 * Measures how much of the photograph the generator changed, and where.
 *
 * This is a verification, never a repair. An earlier version of this system
 * reverted out-of-bounds pixels to the original, and the cure was worse than
 * the disease: the feathered seam and the tone correction it needed were
 * themselves the most visible artefacts in the output, and a planter the model
 * placed slightly off-plan was erased entirely. The model is left alone to
 * produce the image; this function decides whether the image is admissible.
 *
 * Both frames are reduced and blurred before comparison because a generative
 * edit re-encodes every pixel — a full-resolution diff flags the whole frame.
 * Working at low frequency isolates structural change from codec noise.
 */
export async function measureSceneChange(
  original: Uint8Array,
  candidate: Uint8Array,
  threshold = 20,
): Promise<SceneChange> {
  const { width, height } = ANALYSIS;

  const reduce = (bytes: Uint8Array) =>
    sharp(bytes)
      .resize({ width, height, fit: 'fill' })
      .blur(1.4)
      .removeAlpha()
      .raw()
      .toBuffer();

  const [before, after] = await Promise.all([reduce(original), reduce(candidate)]);

  const splitRow = Math.round(height * UPPER_BAND);
  let changedUpper = 0;
  let changedLower = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 3;
      const delta = Math.max(
        Math.abs(before[p]! - after[p]!),
        Math.abs(before[p + 1]! - after[p + 1]!),
        Math.abs(before[p + 2]! - after[p + 2]!),
      );
      if (delta <= threshold) continue;
      if (y < splitRow) changedUpper++;
      else changedLower++;
    }
  }

  const totalPixels = width * height;
  const upperPixels = splitRow * width;
  const lowerPixels = totalPixels - upperPixels;

  return {
    total: (changedUpper + changedLower) / totalPixels,
    upper: upperPixels === 0 ? 0 : changedUpper / upperPixels,
    lower: lowerPixels === 0 ? 0 : changedLower / lowerPixels,
  };
}
