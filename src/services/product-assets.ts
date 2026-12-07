/**
 * Loads the client's product photography from disk, once per process.
 *
 * The reference images are the specification the compositor works against, so
 * they are bundled with the application rather than fetched: a prospecting run
 * must not be able to silently composite a product that has since changed on a
 * remote URL.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Product } from '@/domain/types';

const cache = new Map<string, Uint8Array>();

export async function loadProductImage(product: Product): Promise<Uint8Array> {
  const cached = cache.get(product.id);
  if (cached) return cached;

  // `referenceImage` is a public URL path (/products/…); on disk it lives under public/.
  const file = path.join(process.cwd(), 'public', product.referenceImage);
  const bytes = new Uint8Array(await readFile(file));
  cache.set(product.id, bytes);
  return bytes;
}
