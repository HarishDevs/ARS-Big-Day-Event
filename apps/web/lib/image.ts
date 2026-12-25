const LIMIT = 1_000_000;
const encode = (canvas: HTMLCanvasElement, type: string) => new Promise<Blob | null>(done => canvas.toBlob(done, type, 0.88));

/** Shrinks a picture before upload, so pages load fast and the server does no image work. */
export async function shrinkImage(file: File, maxSide: number): Promise<Blob> {
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(picture.width, picture.height));
  if (scale === 1 && file.size < 200_000 && /^image\/(png|jpeg|webp)$/.test(file.type)) return file;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  // Browsers that cannot write WebP give a PNG instead, which can be too large.
  let blob = await encode(canvas, 'image/webp');
  if (!blob || blob.size > LIMIT) blob = await encode(canvas, 'image/jpeg');
  if (!blob || blob.size > LIMIT) throw new Error('too large');
  return blob;
}
