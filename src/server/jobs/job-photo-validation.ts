import "server-only";

import sharp from "sharp";

import {
  JOB_PHOTO_ALLOWED_TYPES,
  MAX_JOB_PHOTO_SIZE_BYTES,
} from "@/lib/supabase/storage-config";

const MAX_DECODED_IMAGE_PIXELS = 40_000_000;

const FORMATS_BY_CONTENT_TYPE = {
  "image/jpeg": "jpeg",
  "image/png": "png",
  "image/webp": "webp",
} as const;

type JobPhotoContentType = (typeof JOB_PHOTO_ALLOWED_TYPES)[number];

export async function validateJobPhotoBlob(
  blob: Blob,
  expectedSizeBytes: number | bigint,
  expectedContentType: JobPhotoContentType,
  storageContentType: string | undefined,
) {
  const expectedSize = Number(expectedSizeBytes);

  if (
    !Number.isSafeInteger(expectedSize) ||
    expectedSize <= 0 ||
    expectedSize > MAX_JOB_PHOTO_SIZE_BYTES ||
    blob.size !== expectedSize
  ) {
    throw new Error("The uploaded photo does not match its reserved file size.");
  }

  if (
    storageContentType &&
    storageContentType !== expectedContentType
  ) {
    throw new Error(
      "The uploaded photo does not match its reserved content type.",
    );
  }

  const bytes = Buffer.from(await blob.arrayBuffer());
  let metadata: import("sharp").Metadata;

  try {
    metadata = await sharp(bytes, {
      animated: true,
      failOn: "error",
      limitInputPixels: MAX_DECODED_IMAGE_PIXELS,
      sequentialRead: true,
    }).metadata();
  } catch {
    throw new Error("The uploaded file is not a valid supported image.");
  }

  const pageHeight = metadata.pageHeight ?? metadata.height ?? 0;
  const pageCount = metadata.pages ?? 1;
  const decodedPixels =
    (metadata.width ?? 0) * pageHeight * pageCount;

  if (
    metadata.format !== FORMATS_BY_CONTENT_TYPE[expectedContentType] ||
    !metadata.width ||
    !pageHeight ||
    !Number.isSafeInteger(pageCount) ||
    pageCount < 1 ||
    decodedPixels > MAX_DECODED_IMAGE_PIXELS
  ) {
    throw new Error(
      "The uploaded image format or dimensions are not supported.",
    );
  }

  try {
    await sharp(bytes, {
      animated: true,
      failOn: "error",
      limitInputPixels: MAX_DECODED_IMAGE_PIXELS,
      sequentialRead: true,
    })
      .resize({ width: 1, height: 1, fit: "inside" })
      .toBuffer();
  } catch {
    throw new Error("The uploaded file is corrupted or cannot be decoded.");
  }
}
