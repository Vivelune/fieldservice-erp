
export const JOB_PHOTO_BUCKET = "job-photos";

export const MAX_JOB_PHOTOS = 3;

export const MIN_JOB_PHOTOS = 1;

export const MAX_JOB_PHOTO_SIZE_BYTES = 5 * 1024 * 1024;

export const JOB_PHOTO_ALLOWED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type JobPhotoMimeType =
  (typeof JOB_PHOTO_ALLOWED_TYPES)[number];
