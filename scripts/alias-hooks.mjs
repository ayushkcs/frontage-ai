/**
 * Resolves the project's `@/*` path alias for plain `node` runs.
 *
 * Next.js understands tsconfig paths; node does not. This lets the local
 * harnesses in scripts/ import the real pipeline modules rather than a copy,
 * so what they exercise is the code that actually ships.
 */
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function resolve(specifier, context, next) {
  if (!specifier.startsWith('@/')) return next(specifier, context);

  const base = path.join(root, 'src', specifier.slice(2));
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
    if (existsSync(candidate) && !existsSync(path.join(candidate, '.'))) {
      return next(pathToFileURL(candidate).href, context);
    }
  }
  return next(pathToFileURL(`${base}.ts`).href, context);
}
