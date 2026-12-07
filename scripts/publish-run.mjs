/**
 * Turns a captured pipeline run into the README's results section.
 *
 * The brief asks the design note to list the venues the prototype selected.
 * Those venues change on every run by design, so rather than transcribing them
 * by hand this reads a run's event stream, writes the before/after images into
 * docs/results, and replaces the marked block in README.md.
 *
 *   node scripts/publish-run.mjs <run.sse>
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const source = process.argv[2];
if (!source) {
  console.error('usage: node scripts/publish-run.mjs <run.sse>');
  process.exit(1);
}

const events = readFileSync(source, 'utf8')
  .split('\n')
  .filter((line) => line.startsWith('data: '))
  .flatMap((line) => {
    try {
      return [JSON.parse(line.slice(6))];
    } catch {
      return [];
    }
  });

const accepted = events.filter((e) => e.type === 'venue-accepted').map((e) => e.result);
const rejected = events.filter((e) => e.type === 'venue-rejected').map((e) => e.rejection);
const discovered = events.find((e) => e.type === 'discovered')?.total ?? 0;
const finished = events.find((e) => e.type === 'run-finished');

const outDir = path.join('docs', 'results');
mkdirSync(outDir, { recursive: true });

const slug = (text) =>
  text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

const writeImage = (dataUrl, name) => {
  const base64 = dataUrl.split(',')[1];
  writeFileSync(path.join(outDir, name), Buffer.from(base64, 'base64'));
  return `docs/results/${name}`;
};

const PRODUCT_NAMES = {
  'noir-cylinder': 'Noir Cylinder',
  'corten-cube': 'Corten Cube',
  'alabaster-tapered': 'Alabaster Tapered',
};

const SOURCE_NAMES = {
  'street-view': 'Street View',
  'place-photo': 'Google Business photo',
  website: 'Venue website',
};

const lines = [];
lines.push(
  `Produced by one unattended run. ${discovered} candidates discovered, ` +
    `${finished?.examined ?? 0} examined in detail, ${accepted.length} delivered in ` +
    `${Math.round((finished?.durationMs ?? 0) / 1000)}s. Re-running explores different London ` +
    'cells and will select different venues — that is the point of the selection being automated.',
  '',
);

for (const [index, result] of accepted.entries()) {
  const key = slug(result.venue.name);
  const before = writeImage(result.frontage.image, `${key}-before.jpg`);
  const after = writeImage(result.final.image, `${key}-after.jpg`);
  const quality = result.final.quality;

  const change = result.final.change;
  const attempts = result.attempts.length;

  lines.push(
    `### ${index + 1}. ${result.venue.name}`,
    '',
    `**${result.venue.address}** · \`${result.venue.postcode ?? 'n/a'}\``,
    '',
    `| | |`,
    `|---|---|`,
    `| ![Captured frontage](${before}) | ![With planters installed](${after}) |`,
    `| Captured via ${SOURCE_NAMES[result.frontage.source] ?? result.frontage.source} | ` +
      `${PRODUCT_NAMES[result.final.productId] ?? result.final.productId} installed |`,
    '',
    `Suitability ${result.frontage.assessment.suitability.toFixed(2)}. ` +
      `${PRODUCT_NAMES[result.final.productId] ?? result.final.productId} chosen because ` +
      `${result.product.reason.charAt(0).toLowerCase()}${result.product.reason.slice(1)} ` +
      `Accepted on attempt ${attempts}.`,
    '',
    `Scene change against the original: **${(change.total * 100).toFixed(1)}%** of the frame, of ` +
      `which **${(change.upper * 100).toFixed(1)}%** is above the ground plane — the band holding ` +
      `the building, signage and sky, where a planter cannot reach. ` +
      `QC ${quality.overall.toFixed(2)} — fidelity ${quality.productFidelity.toFixed(2)}, ` +
      `placement ${quality.placement.toFixed(2)}, scale ${quality.scalePlausibility.toFixed(2)}, ` +
      `grounding ${quality.grounding.toFixed(2)}, lighting ${quality.lightingConsistency.toFixed(2)}, ` +
      `integrity ${quality.sceneIntegrity.toFixed(2)}.`,
    '',
    `> ${result.frontage.assessment.reason}`,
    '',
  );
}

if (rejected.length > 0) {
  lines.push('### What the same run rejected', '');
  for (const rejection of rejected) {
    const where = rejection.stage === 'capture' ? 'no usable frontage' : `failed at ${rejection.stage}`;
    lines.push(
      `- **${rejection.venue.name}** (${rejection.venue.postcode ?? 'n/a'}) — ${where}. ` +
        rejection.reason.replace(/\s+/g, ' ').trim(),
    );
  }
  lines.push('');
}

const block = lines.join('\n');
const readmePath = 'README.md';
const readme = readFileSync(readmePath, 'utf8');
const marker = '<!-- RUN RESULTS -->';
const start = readme.indexOf(marker);
if (start === -1) throw new Error('README is missing the run-results marker');

const after = readme.indexOf('\n---', start);
const updated = readme.slice(0, start) + marker + '\n\n' + block + readme.slice(after);
writeFileSync(readmePath, updated);

console.log(`wrote ${accepted.length} venues and ${rejected.length} rejections into README.md`);
