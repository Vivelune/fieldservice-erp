import { describe, expect, it } from "vitest";
import sharp from "sharp";

import { validateJobPhotoBlob } from "@/server/jobs/job-photo-validation";

const imageCases = [
  { contentType: "image/jpeg" as const, format: "jpeg" as const },
  { contentType: "image/png" as const, format: "png" as const },
  { contentType: "image/webp" as const, format: "webp" as const },
];

async function createImage(format: "jpeg" | "png" | "webp") {
  return sharp({
    create: {
      width: 2,
      height: 2,
      channels: 3,
      background: { r: 80, g: 120, b: 160 },
    },
  })
    .toFormat(format)
    .toBuffer();
}

describe("job photo image validation", () => {
  it.each(imageCases)(
    "fully decodes valid $contentType files",
    async ({ contentType, format }) => {
      const bytes = await createImage(format);

      await expect(
        validateJobPhotoBlob(
          new Blob([bytes]),
          bytes.length,
          contentType,
          contentType,
        ),
      ).resolves.toBeUndefined();
    },
  );

  it("rejects files that only claim an allowed MIME type", async () => {
    const bytes = await createImage("png");

    await expect(
      validateJobPhotoBlob(
        new Blob([bytes]),
        bytes.length,
        "image/jpeg",
        "image/jpeg",
      ),
    ).rejects.toThrow("format or dimensions");
  });

  it("rejects corrupted image bytes", async () => {
    const bytes = Buffer.alloc(32, 0);

    await expect(
      validateJobPhotoBlob(
        new Blob([bytes]),
        bytes.length,
        "image/jpeg",
        "image/jpeg",
      ),
    ).rejects.toThrow("not a valid supported image");
  });

  it("rejects storage MIME metadata that differs from the reservation", async () => {
    const bytes = await createImage("jpeg");

    await expect(
      validateJobPhotoBlob(
        new Blob([bytes]),
        bytes.length,
        "image/jpeg",
        "image/png",
      ),
    ).rejects.toThrow("reserved content type");
  });

  it("allows missing storage MIME metadata when image bytes are valid", async () => {
    const bytes = await createImage("jpeg");

    await expect(
      validateJobPhotoBlob(
        new Blob([bytes]),
        bytes.length,
        "image/jpeg",
        undefined,
      ),
    ).resolves.toBeUndefined();
  });

  it("rejects a blob exceeding the 5 MB limit before decoding", async () => {
    const oversized = new Blob([new Uint8Array(5 * 1024 * 1024 + 1)]);

    await expect(
      validateJobPhotoBlob(
        oversized,
        oversized.size,
        "image/png",
        "image/png",
      ),
    ).rejects.toThrow("reserved file size");
  });

  it("rejects storage bytes whose actual size differs from the reservation", async () => {
    const bytes = await createImage("webp");

    await expect(
      validateJobPhotoBlob(
        new Blob([bytes]),
        bytes.length + 1,
        "image/webp",
        "image/webp",
      ),
    ).rejects.toThrow("reserved file size");
  });
});
