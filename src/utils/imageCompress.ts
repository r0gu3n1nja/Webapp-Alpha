import { MEDIA_MAX_BYTES, MediaError } from '../data/media';

export const MAX_EDGE = 1600;
/** Inputs bigger than this are refused before decoding (a phone photo is ~5–15 MB). */
const MAX_INPUT_BYTES = 40 * 1024 * 1024;
const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
/** Tried in order until the result fits: [scale of the 1600px size, quality]. */
const STEPS: Array<[number, number]> = [[1, 0.82], [1, 0.7], [1, 0.6], [0.75, 0.6], [0.5, 0.6]];

export interface CompressedImage {
  blob: Blob;
  ext: 'webp' | 'jpg';
}

/** Width and height scaled so the longer side is at most `max` (never enlarged). */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Runs `encode` through STEPS until a result is at most 2 MB. */
export async function shrinkToLimit(encode: (scale: number, quality: number) => Promise<Blob>): Promise<Blob> {
  for (const [scale, quality] of STEPS) {
    const blob = await encode(scale, quality);
    if (blob.size <= MEDIA_MAX_BYTES) return blob;
  }
  throw new MediaError('This image is too large even after compression.');
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new MediaError('Could not encode the image.'))), type, quality),
  );
}

/**
 * Re-encodes every image (which also drops EXIF data such as GPS position) as WebP, at most 1600px on
 * the longer side and 2 MB. Browsers that can't encode WebP (Safari returns PNG) get JPEG on white.
 * GIFs keep their first frame only. SVG and other types are refused.
 */
export async function compressImage(file: Blob): Promise<CompressedImage> {
  if (!ACCEPTED.includes(file.type)) throw new MediaError('Use a PNG, JPEG, WebP or GIF image.');
  if (file.size > MAX_INPUT_BYTES) throw new MediaError('This image file is too large (over 40 MB).');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new MediaError('This image could not be read.');
  }
  const size = fitWithin(bitmap.width, bitmap.height, MAX_EDGE);
  const canvas = document.createElement('canvas');
  let ext: CompressedImage['ext'] = 'webp';
  try {
    const blob = await shrinkToLimit(async (scale, quality) => {
      canvas.width = Math.max(1, Math.round(size.width * scale));
      canvas.height = Math.max(1, Math.round(size.height * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new MediaError('Could not encode the image.');
      if (ext === 'webp') {
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const webp = await toBlob(canvas, 'image/webp', quality);
        if (webp.type === 'image/webp') return webp;
        ext = 'jpg';
      }
      context.fillStyle = '#ffffff'; // JPEG has no transparency
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return toBlob(canvas, 'image/jpeg', quality);
    });
    return { blob, ext };
  } finally {
    bitmap.close();
  }
}
