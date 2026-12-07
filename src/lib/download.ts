/**
 * Client-side export of a result's images.
 *
 * Every download — before, after, or both — is built on a canvas so it can be
 * sent to a venue owner as a self-explanatory file: labelled frames with the
 * venue named underneath.
 */

export function slugify(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'venue';
}

export function saveUrl(url: string, filename: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load ${src.slice(0, 40)}`));
    image.src = src;
  });
}

function roundedClip(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.clip();
}

function chip(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, scale: number, font: string) {
  ctx.font = `500 ${22 * scale}px ${font}`;
  const padX = 16 * scale;
  const h = 42 * scale;
  const w = ctx.measureText(text).width + padX * 2;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + padX, y + h / 2 + scale);
}

export interface ExportFrame {
  readonly src: string;
  readonly label: string;
}

/**
 * One or more frames side by side at a common height, each labelled, with the
 * venue's name and address underneath — so every exported file explains
 * itself when it is forwarded on without the app around it.
 */
export async function composeExport({
  frames,
  title,
  subtitle,
}: {
  frames: readonly ExportFrame[];
  title: string;
  subtitle: string;
}): Promise<Blob> {
  const images = await Promise.all(frames.map((frame) => loadImage(frame.src)));

  // Same height for every frame, at the largest resolution supplied.
  const height = Math.max(...images.map((image) => image.naturalHeight));
  const widths = images.map((image) => Math.round((image.naturalWidth / image.naturalHeight) * height));

  const scale = height / 1024;
  const pad = Math.round(40 * scale);
  const gap = Math.round(16 * scale);
  const footer = Math.round(120 * scale);
  const radius = 14 * scale;
  const font = getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';

  const canvas = document.createElement('canvas');
  canvas.width = pad * 2 + widths.reduce((sum, w) => sum + w, 0) + gap * (frames.length - 1);
  canvas.height = pad + height + footer;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  let x = pad;
  images.forEach((image, index) => {
    const w = widths[index]!;
    ctx.save();
    roundedClip(ctx, x, pad, w, height, radius);
    ctx.drawImage(image, x, pad, w, height);
    ctx.restore();
    chip(ctx, frames[index]!.label, x + 20 * scale, pad + 20 * scale, scale, font);
    x += w + gap;
  });

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#141413';
  ctx.font = `600 ${32 * scale}px ${font}`;
  ctx.fillText(title, pad, pad + height + 60 * scale);
  ctx.fillStyle = '#8d8c85';
  ctx.font = `400 ${21 * scale}px ${font}`;
  ctx.fillText(subtitle, pad, pad + height + 94 * scale);

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Export failed'))), 'image/jpeg', 0.92),
  );
}
