/**
 * Last-resort frontage source: the venue's own website.
 *
 * Deliberately shallow — one page, no crawling, no JavaScript execution. It
 * looks for the images a business actually uses to show its premises: the
 * social preview image, and any image whose markup hints at the exterior.
 * If that fails we would rather drop the venue than start spidering a site.
 */
import { getBytes } from '@/lib/http';

const EXTERIOR_HINTS = /(exterior|frontage|shopfront|storefront|outside|facade|entrance|street)/i;
const SKIP = /(logo|icon|sprite|avatar|favicon|placeholder|\.svg($|\?))/i;

/** Pulls up to `limit` plausible exterior photographs from a venue's homepage. */
export async function fetchWebsiteImages(
  websiteUrl: string,
  limit = 3,
): Promise<Array<{ bytes: Uint8Array; sourceUrl: string }>> {
  const html = await fetchHtml(websiteUrl);
  if (!html) return [];

  const base = new URL(websiteUrl);
  const candidates = rankCandidates(html, base).slice(0, limit);

  const fetched = await Promise.all(
    candidates.map(async (url) => {
      try {
        const { bytes, contentType } = await getBytes(url, {
          service: 'Venue website',
          timeoutMs: 8_000,
          retries: 0,
        });
        if (!contentType.startsWith('image/') || bytes.byteLength < 20_000) return null;
        return { bytes, sourceUrl: url };
      } catch {
        return null;
      }
    }),
  );

  return fetched.filter((item): item is { bytes: Uint8Array; sourceUrl: string } => item !== null);
}

async function fetchHtml(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(8_000),
      headers: { 'User-Agent': 'FrontageAI/1.0 (+prospecting prototype)' },
    });
    if (!response.ok) return null;
    const type = response.headers.get('content-type') ?? '';
    if (!type.includes('text/html')) return null;
    return (await response.text()).slice(0, 400_000);
  } catch {
    return null;
  }
}

/** Social preview images first, then exterior-hinted markup, then the rest. */
function rankCandidates(html: string, base: URL): string[] {
  const scored = new Map<string, number>();

  const consider = (raw: string | undefined, score: number) => {
    if (!raw || SKIP.test(raw)) return;
    try {
      const resolved = new URL(raw, base).toString();
      scored.set(resolved, Math.max(scored.get(resolved) ?? 0, score));
    } catch {
      /* unparseable src */
    }
  };

  for (const match of html.matchAll(
    /<meta[^>]+property=["'](?:og:image|twitter:image)["'][^>]+content=["']([^"']+)["']/gi,
  )) {
    consider(match[1], 3);
  }

  for (const match of html.matchAll(/<img\b[^>]*>/gi)) {
    const tag = match[0];
    const src = /src=["']([^"']+)["']/i.exec(tag)?.[1];
    consider(src, EXTERIOR_HINTS.test(tag) ? 2 : 1);
  }

  return [...scored.entries()].sort((a, b) => b[1] - a[1]).map(([url]) => url);
}
