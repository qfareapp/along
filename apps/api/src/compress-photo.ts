import sharp from "sharp";

export const MAX_PHOTO_BYTES = 100_000;
/** Moments carry up to six photos, so each may be larger. */
export const MAX_MOMENT_PHOTO_BYTES = 200_000;

/** Normalize orientation, strip metadata and enforce the byte budget before storage. */
export async function compressPhoto(
  input: Buffer,
  maxBytes = MAX_PHOTO_BYTES,
): Promise<Buffer> {
  for (let edge = 1600; edge >= 100; edge = Math.floor(edge * 0.7)) {
    for (const quality of [82, 65, 45]) {
      const bytes = await sharp(input, {
        limitInputPixels: 40000000,
        animated: false,
      })
        .rotate()
        .resize({
          width: edge,
          height: edge,
          fit: "inside",
          withoutEnlargement: true,
        })
        .jpeg({ quality, mozjpeg: true })
        .toBuffer();
      if (bytes.length > 0 && bytes.length < maxBytes) return bytes;
    }
  }
  throw new Error(
    `This photo could not be compressed under ${Math.round(maxBytes / 1000)} KB.`,
  );
}

/** Crop a banner to 3:1 and keep it under 200 KB. */
export async function compressBanner(input: Buffer): Promise<Buffer> {
  for (const width of [1200, 900, 600]) {
    for (const quality of [82, 65, 45]) {
      const bytes = await sharp(input, { limitInputPixels: 40000000, animated: false })
        .rotate()
        .resize({ width, height: width / 3, fit: "cover", position: "attention" })
        .jpeg({ quality, mozjpeg: true })
        .toBuffer();
      if (bytes.length > 0 && bytes.length < MAX_MOMENT_PHOTO_BYTES) return bytes;
    }
  }
  throw new Error("This banner could not be compressed under 200 KB.");
}
