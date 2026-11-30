// Redimensiona y comprime imágenes en el navegador antes de guardarlas.
// También elimina metadatos EXIF (ubicación GPS, etc.) al re-codificar en canvas.

export async function fileToCompressedDataUrl(file: Blob, maxSize = 1024, quality = 0.82): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('El archivo no es una imagen');
  if (file.size > 25 * 1024 * 1024) throw new Error('Imagen demasiado grande (máx. 25 MB)');
  const bitmap = await createImageBitmap(file);
  return bitmapToDataUrl(bitmap, maxSize, quality);
}

export function bitmapToDataUrl(source: ImageBitmap | HTMLVideoElement | HTMLCanvasElement, maxSize = 1024, quality = 0.82): string {
  const w = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
  const h = source instanceof HTMLVideoElement ? source.videoHeight : source.height;
  const scale = Math.min(1, maxSize / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas no disponible');
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

/** Imagen de reserva (SVG) para productos sin foto, coloreada según la categoría */
export function placeholderImage(label: string): string {
  let hash = 0;
  for (const ch of label) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = hash % 360;
  const initials = label
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('')
    .replace(/[^A-Z0-9ÁÉÍÓÚÑ]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},45%,28%)"/><stop offset="1" stop-color="hsl(${(hue + 40) % 360},50%,14%)"/></linearGradient></defs><rect width="400" height="400" fill="url(#g)"/><text x="200" y="230" font-family="Georgia,serif" font-size="120" fill="rgba(255,255,255,.85)" text-anchor="middle">${initials || '?'}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
