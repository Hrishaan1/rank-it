/**
 * Client-side photo compression. Photos never leave the device:
 * the file is decoded, scaled down, re-encoded and returned as a small data URL
 * that fits comfortably in localStorage.
 */

const MAX_SIDE = 480;
const TARGET_CHARS = 75_000; // about 55 KB of base64 data
const HARD_CHARS = 110_000;

type Source = { w: number; h: number; close: () => void; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void };

async function decode(file: File): Promise<Source> {
  // Preferred path: createImageBitmap (fast, applies EXIF rotation in modern browsers).
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file);
      return {
        w: bmp.width,
        h: bmp.height,
        close: () => bmp.close(),
        draw: (ctx, w, h) => ctx.drawImage(bmp, 0, 0, w, h),
      };
    } catch {
      // Fall through to the <img> path (for example for SVG or some HEIC files).
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('decode failed'));
      el.src = url;
    });
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    return {
      w,
      h,
      close: () => URL.revokeObjectURL(url),
      draw: (ctx, cw, ch) => ctx.drawImage(img, 0, 0, cw, ch),
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

let cachedType: string | null = null;

function bestType(): string {
  if (cachedType) return cachedType;
  try {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    const webp = c.toDataURL('image/webp', 0.8);
    cachedType = webp.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
  } catch {
    cachedType = 'image/jpeg';
  }
  return cachedType;
}

/**
 * Compress an image file to a data URL whose longest side is at most 480 px.
 * Returns a JPEG/WebP data URL, normally 20-60 KB.
 */
export async function compressImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Not an image');
  if (file.size > 40 * 1024 * 1024) throw new Error('Image too large');
  const src = await decode(file);
  try {
    if (!src.w || !src.h) throw new Error('Empty image');
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas not available');
    const type = bestType();
    const initialScale = Math.min(1, MAX_SIDE / Math.max(src.w, src.h));
    let scale = initialScale;

    for (let attempt = 0; attempt < 6; attempt += 1) {
      const w = Math.max(8, Math.round(src.w * scale));
      const h = Math.max(8, Math.round(src.h * scale));
      canvas.width = w;
      canvas.height = h;
      // White base so transparent PNGs do not turn black in JPEG.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      src.draw(ctx, w, h);

      const qualities = type === 'image/webp' ? [0.82, 0.72, 0.62, 0.52] : [0.82, 0.72, 0.62, 0.5];
      let smallest = '';
      for (const q of qualities) {
        const url = canvas.toDataURL(type, q);
        smallest = url;
        if (url.length <= TARGET_CHARS) return url;
      }
      if (smallest.length <= HARD_CHARS) return smallest;
      scale *= 0.78; // still too big: shrink and try again
    }
    // Last resort: return whatever the smallest attempt produced.
    const w = Math.max(8, Math.round(src.w * scale));
    const h = Math.max(8, Math.round(src.h * scale));
    canvas.width = w;
    canvas.height = h;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    src.draw(ctx, w, h);
    return canvas.toDataURL(type === 'image/webp' ? 'image/webp' : 'image/jpeg', 0.5);
  } finally {
    src.close();
  }
}

/** Turn "IMG_2034.HEIC" into "IMG 2034". */
export function nameFromFile(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  return (base || 'Photo').slice(0, 40);
}
