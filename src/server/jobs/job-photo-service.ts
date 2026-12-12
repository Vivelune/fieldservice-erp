
import "server-only";

import { randomUUID } from "node:crypto";
import { z } from "zod";

import type { JobPhotoUploadReservation } from "@/generated/prisma/client";
import { requirePermission } from "@/lib/auth/permissions";
import type { SessionContext } from "@/lib/auth/session-context";
import { withAuthenticatedTenant } from "@/lib/auth/with-authenticated-tenant";
import type { TenantTransaction } from "@/lib/tenancy/with-tenant";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

import {
  JOB_PHOTO_ALLOWED_TYPES,
  JOB_PHOTO_BUCKET,
  MAX_JOB_PHOTO_SIZE_BYTES,
  MAX_JOB_PHOTOS,
} from "@/lib/supabase/storage-config";
import { validateJobPhotoBlob } from "@/server/jobs/job-photo-validation";

const uploadRequestSchema = z.object({
  jobId: z.string().uuid(),
  fileName: z.string().trim().min(1).max(255),
  contentType: z.enum(JOB_PHOTO_ALLOWED_TYPES),
  sizeBytes: z.number().int().positive().max(MAX_JOB_PHOTO_SIZE_BYTES),
});

const confirmUploadSchema = z.object({
  jobId: z.string().uuid(),
  reservationId: z.string().uuid(),
});

const MIME_EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;

const SIGNED_VIEW_URL_SECONDS = 10 * 60;
const UPLOAD_RESERVATION_TTL_SECONDS = 2 * 60 * 60;
const CLEANUP_GRACE_PERIOD_MS = 60 * 1000;

function sanitizeFileName(fileName: string) {
  return fileName
    .replace(/[/\\]/g, "_")
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .trim()
    .slice(0, 255);
}

function isExpectedStorageKey(
  storageKey: string,
  tenantId: string,
  jobId: string,
  contentType: string,
) {
  const extension = MIME_EXTENSIONS[
    contentType as keyof typeof MIME_EXTENSIONS
  ];

  if (!extension) {
    return false;
  }

  return new RegExp(
    `^tenants/${tenantId}/jobs/${jobId}/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\.${extension}$`,
    "i",
  ).test(storageKey);
}

async function assertJobAccess(
  tx: TenantTransaction,
  context: SessionContext,
  jobId: string,
  requireInProgress = true,
) {
  requirePermission(context.role, "UPDATE_JOB_STATUS");

  const job = await tx.job.findFirst({
    where: {
      id: jobId,
      tenantId: context.tenantId,
    },
    select: {
      id: true,
      tenantId: true,
      assignedToId: true,
      status: true,
    },
  });

  if (!job) {
    throw new Error("Job not found.");
  }

  if (requireInProgress && job.status !== "IN_PROGRESS") {
    throw new Error(
      "Photos can only be uploaded to jobs that are in progress.",
    );
  }

  if (context.role === "TECHNICIAN") {
    const membership = await tx.membership.findFirst({
      where: {
        tenantId: context.tenantId,
        userId: context.userId,
        role: "TECHNICIAN",
      },
      select: {
        id: true,
      },
    });

    if (!membership || job.assignedToId !== membership.id) {
      throw new Error(
        "You can only access photos for jobs assigned to you.",
      );
    }
  }

  return job;
}

async function checkJobAccess(
  jobId: string,
  requireInProgress = true,
) {
  return withAuthenticatedTenant(async (tx, context) => {
    const job = await assertJobAccess(
      tx,
      context,
      jobId,
      requireInProgress,
    );

    return {
      tenantId: context.tenantId,
      jobId: job.id,
    };
  });
}

async function lockJobForUpdate(
  tx: TenantTransaction,
  tenantId: string,
  jobId: string,
) {
  await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id
    FROM jobs
    WHERE tenant_id = ${tenantId}::uuid
      AND id = ${jobId}::uuid
    FOR UPDATE
  `;
}

async function markReservationFailed(
  reservation: JobPhotoUploadReservation,
) {
  await withAuthenticatedTenant(async (tx, context) => {
    if (
      context.tenantId !== reservation.tenantId ||
      context.userId !== reservation.userId
    ) {
      throw new Error(
        "The upload reservation cannot be safely released by this user.",
      );
    }

    await tx.jobPhotoUploadReservation.updateMany({
      where: {
        id: reservation.id,
        tenantId: reservation.tenantId,
        jobId: reservation.jobId,
        userId: reservation.userId,
        status: "PENDING",
      },
      data: {
        status: "FAILED",
      },
    });
  });
}

async function cleanupUnregisteredUpload(
  reservation: JobPhotoUploadReservation,
) {
  const shouldRemove = await withAuthenticatedTenant(
    async (tx, context) => {
      if (
        context.tenantId !== reservation.tenantId ||
        context.userId !== reservation.userId
      ) {
        throw new Error(
          "The uploaded photo cannot be safely cleaned up by this user.",
        );
      }

      await lockJobForUpdate(
        tx,
        reservation.tenantId,
        reservation.jobId,
      );

      const photo = await tx.jobPhoto.findFirst({
        where: {
          tenantId: reservation.tenantId,
          jobId: reservation.jobId,
          storageKey: reservation.storageKey,
        },
        select: {
          id: true,
        },
      });

      if (photo) {
        return false;
      }

      const currentReservation =
        await tx.jobPhotoUploadReservation.findFirst({
          where: {
            id: reservation.id,
            tenantId: reservation.tenantId,
            jobId: reservation.jobId,
            userId: reservation.userId,
          },
          select: {
            status: true,
          },
        });

      if (currentReservation?.status === "CONFIRMED") {
        return false;
      }

      if (currentReservation?.status === "PENDING") {
        await tx.jobPhotoUploadReservation.updateMany({
          where: {
            id: reservation.id,
            tenantId: reservation.tenantId,
            jobId: reservation.jobId,
            userId: reservation.userId,
            status: "PENDING",
          },
          data: {
            status: "FAILED",
          },
        });
      }

      return true;
    },
  );

  if (!shouldRemove) {
    return;
  }

  const { error } = await getSupabaseAdmin().storage
    .from(JOB_PHOTO_BUCKET)
    .remove([reservation.storageKey]);

  if (error) {
    throw new Error("Could not remove the unregistered uploaded photo.");
  }
}

/**
 * Lazily removes expired unregistered objects for an authorized job.
 * The grace period ensures the Supabase signed upload token has expired.
 */
export async function cleanupExpiredJobPhotoReservations(
  jobIdInput: unknown,
) {
  const jobId = z.string().uuid().parse(jobIdInput);
  const cutoff = new Date(Date.now() - CLEANUP_GRACE_PERIOD_MS);

  const expired = await withAuthenticatedTenant(
    async (tx, context) => {
      await lockJobForUpdate(tx, context.tenantId, jobId);
      await assertJobAccess(tx, context, jobId, false);

      const reservations =
        await tx.jobPhotoUploadReservation.findMany({
          where: {
            tenantId: context.tenantId,
            jobId,
            status: {
              in: ["PENDING", "FAILED"],
            },
            expiresAt: {
              lte: cutoff,
            },
          },
          select: {
            id: true,
            storageKey: true,
            status: true,
          },
        });

      if (reservations.length === 0) {
        return {
          tenantId: context.tenantId,
          reservations: [],
        };
      }

      const photos = await tx.jobPhoto.findMany({
        where: {
          tenantId: context.tenantId,
          jobId,
          storageKey: {
            in: reservations.map((reservation) => reservation.storageKey),
          },
        },
        select: {
          storageKey: true,
        },
      });
      const registeredKeys = new Set(
        photos.map((photo) => photo.storageKey),
      );
      const unregistered = reservations.filter(
        (reservation) =>
          !registeredKeys.has(reservation.storageKey) &&
          JOB_PHOTO_ALLOWED_TYPES.some((contentType) =>
            isExpectedStorageKey(
              reservation.storageKey,
              context.tenantId,
              jobId,
              contentType,
            ),
          ),
      );
      const pendingIds = reservations
        .filter((reservation) => reservation.status === "PENDING")
        .map((reservation) => reservation.id);

      if (pendingIds.length > 0) {
        await tx.jobPhotoUploadReservation.updateMany({
          where: {
            id: {
              in: pendingIds,
            },
            tenantId: context.tenantId,
            jobId,
            status: "PENDING",
          },
          data: {
            status: "FAILED",
          },
        });
      }

      return {
        tenantId: context.tenantId,
        reservations: unregistered,
      };
    },
  );

  for (const reservation of expired.reservations) {
    const { error } = await getSupabaseAdmin().storage
      .from(JOB_PHOTO_BUCKET)
      .remove([reservation.storageKey]);

    if (error) {
      throw new Error("Could not clean up an expired job photo upload.");
    }
  }

  if (expired.reservations.length > 0) {
    await withAuthenticatedTenant(async (tx, context) => {
      if (context.tenantId !== expired.tenantId) {
        throw new Error("The expired uploads belong to another tenant.");
      }

      await lockJobForUpdate(tx, context.tenantId, jobId);

      const currentPhotos = await tx.jobPhoto.findMany({
        where: {
          tenantId: context.tenantId,
          jobId,
          storageKey: {
            in: expired.reservations.map(
              (reservation) => reservation.storageKey,
            ),
          },
        },
        select: {
          storageKey: true,
        },
      });
      const registeredKeys = new Set(
        currentPhotos.map((photo) => photo.storageKey),
      );
      const reservationIds = expired.reservations
        .filter(
          (reservation) => !registeredKeys.has(reservation.storageKey),
        )
        .map((reservation) => reservation.id);

      if (reservationIds.length > 0) {
        await tx.jobPhotoUploadReservation.deleteMany({
          where: {
            id: {
              in: reservationIds,
            },
            tenantId: context.tenantId,
            jobId,
            status: "FAILED",
            expiresAt: {
              lte: cutoff,
            },
          },
        });
      }
    });
  }

  return {
    cleanedCount: expired.reservations.length,
  };
}

/**
 * Creates a tenant-scoped, temporary upload token.
 * The browser receives the token, never the Supabase secret key.
 */
export async function createJobPhotoUploadUrl(input: unknown) {
  const data = uploadRequestSchema.parse(input);
  const fileName = sanitizeFileName(data.fileName);

  if (!fileName) {
    throw new Error("Invalid photo filename.");
  }

  await cleanupExpiredJobPhotoReservations(data.jobId);
  const reservation = await withAuthenticatedTenant(
    async (tx, context) => {
      await lockJobForUpdate(tx, context.tenantId, data.jobId);

      const job = await assertJobAccess(
        tx,
        context,
        data.jobId,
      );

      const now = new Date();
      const photoCount = await tx.jobPhoto.count({
        where: {
          tenantId: context.tenantId,
          jobId: job.id,
        },
      });
      const activeReservationCount =
        await tx.jobPhotoUploadReservation.count({
          where: {
            tenantId: context.tenantId,
            jobId: job.id,
            status: "PENDING",
            expiresAt: {
              gt: now,
            },
          },
        });

      if (photoCount + activeReservationCount >= MAX_JOB_PHOTOS) {
        throw new Error(
          `A job can have a maximum of ${MAX_JOB_PHOTOS} photos.`,
        );
      }

      return tx.jobPhotoUploadReservation.create({
        data: {
          tenantId: context.tenantId,
          jobId: job.id,
          userId: context.userId,
          storageKey:
            `tenants/${context.tenantId}/jobs/${job.id}/${randomUUID()}.${MIME_EXTENSIONS[data.contentType]}`,
          fileName,
          contentType: data.contentType,
          sizeBytes: BigInt(data.sizeBytes),
          expiresAt: new Date(
            now.getTime() +
              UPLOAD_RESERVATION_TTL_SECONDS * 1000,
          ),
        },
      });
    },
  );

  try {
    const { data: signedUpload, error } =
      await getSupabaseAdmin().storage
        .from(JOB_PHOTO_BUCKET)
        .createSignedUploadUrl(reservation.storageKey, {
          upsert: false,
        });

    if (error || !signedUpload) {
      throw new Error("Could not create a secure photo upload URL.");
    }

    return {
      reservationId: reservation.id,
      signedUrl: signedUpload.signedUrl,
      fileName: reservation.fileName,
      contentType: reservation.contentType,
      sizeBytes: data.sizeBytes,
      expiresInSeconds: UPLOAD_RESERVATION_TTL_SECONDS,
    };
  } catch (error) {
    try {
      await markReservationFailed(reservation);
    } catch (releaseError) {
      console.error(
        "Could not release a failed job photo reservation:",
        releaseError,
      );
    }

    throw error;
  }
}

/**
 * Verifies an uploaded object and registers it in Neon.
 */
export async function confirmJobPhotoUpload(input: unknown) {
  const data = confirmUploadSchema.parse(input);
  const { reservation, registeredPhoto } = await withAuthenticatedTenant(
    async (tx, context) => {
      const currentReservation =
        await tx.jobPhotoUploadReservation.findFirst({
          where: {
            id: data.reservationId,
            tenantId: context.tenantId,
            jobId: data.jobId,
            userId: context.userId,
          },
        });

      if (!currentReservation) {
        throw new Error("Photo upload reservation not found.");
      }

      if (currentReservation.status === "CONFIRMED") {
        await assertJobAccess(tx, context, data.jobId, false);
        const registeredPhoto = await tx.jobPhoto.findFirst({
          where: {
            tenantId: context.tenantId,
            jobId: data.jobId,
            storageKey: currentReservation.storageKey,
          },
        });

        if (!registeredPhoto) {
          throw new Error(
            "The confirmed photo registration could not be found.",
          );
        }

        return {
          reservation: currentReservation,
          registeredPhoto,
        };
      }

      return {
        reservation: currentReservation,
        registeredPhoto: null,
      };
    },
  );

  if (registeredPhoto) {
    return {
      id: registeredPhoto.id,
      jobId: registeredPhoto.jobId,
      fileName: registeredPhoto.fileName,
      contentType: registeredPhoto.contentType,
      sizeBytes: registeredPhoto.sizeBytes.toString(),
      uploadedAt: registeredPhoto.uploadedAt,
    };
  }

  if (reservation.status === "CONFIRMED") {
    throw new Error("Photo upload reservation has already been used.");
  }

  if (reservation.status === "FAILED") {
    await cleanupUnregisteredUpload(reservation);
    throw new Error("Photo upload reservation has already been used.");
  }

  try {
    await checkJobAccess(data.jobId);

    if (reservation.expiresAt <= new Date()) {
      throw new Error("Photo upload reservation has expired.");
    }

    const contentType = JOB_PHOTO_ALLOWED_TYPES.find(
      (allowedType) => allowedType === reservation.contentType,
    );

    if (!contentType) {
      throw new Error("Unsupported photo content type.");
    }

    if (
      !isExpectedStorageKey(
        reservation.storageKey,
        reservation.tenantId,
        reservation.jobId,
        contentType,
      )
    ) {
      throw new Error("Invalid photo storage path.");
    }

    const { data: fileInfo, error: infoError } =
      await getSupabaseAdmin().storage
        .from(JOB_PHOTO_BUCKET)
        .info(reservation.storageKey);

    if (infoError || !fileInfo) {
      throw new Error(
        "The uploaded photo could not be verified.",
      );
    }

    if (fileInfo.size !== Number(reservation.sizeBytes)) {
      throw new Error(
        "The uploaded photo does not match its reserved file details.",
      );
    }

    if (
      fileInfo.size <= 0 ||
      fileInfo.size > MAX_JOB_PHOTO_SIZE_BYTES
    ) {
      throw new Error("The uploaded photo exceeds the size limit.");
    }

    const { data: fileBlob, error: downloadError } =
      await getSupabaseAdmin().storage
        .from(JOB_PHOTO_BUCKET)
        .download(reservation.storageKey);

    if (downloadError || !fileBlob) {
      throw new Error(
        "The uploaded photo could not be inspected.",
      );
    }

    await validateJobPhotoBlob(
      fileBlob,
      reservation.sizeBytes,
      contentType,
      fileInfo.metadata?.mimetype,
    );

    const photo = await withAuthenticatedTenant(
      async (tx, context) => {
        await lockJobForUpdate(
          tx,
          reservation.tenantId,
          reservation.jobId,
        );
        await assertJobAccess(tx, context, data.jobId);

        const now = new Date();
        const currentReservation =
          await tx.jobPhotoUploadReservation.findFirst({
            where: {
              id: reservation.id,
              tenantId: reservation.tenantId,
              jobId: reservation.jobId,
              userId: context.userId,
              status: "PENDING",
              expiresAt: {
                gt: now,
              },
            },
          });

        if (!currentReservation) {
          throw new Error(
            "Photo upload reservation is expired or has already been used.",
          );
        }

        const photoCount = await tx.jobPhoto.count({
          where: {
            tenantId: reservation.tenantId,
            jobId: reservation.jobId,
          },
        });
        const activeReservationCount =
          await tx.jobPhotoUploadReservation.count({
            where: {
              tenantId: reservation.tenantId,
              jobId: reservation.jobId,
              status: "PENDING",
              expiresAt: {
                gt: now,
              },
            },
          });

        if (
          photoCount + activeReservationCount >
          MAX_JOB_PHOTOS
        ) {
          throw new Error(
            `A job can have a maximum of ${MAX_JOB_PHOTOS} photos.`,
          );
        }

        const consumed =
          await tx.jobPhotoUploadReservation.updateMany({
            where: {
              id: reservation.id,
              tenantId: reservation.tenantId,
              jobId: reservation.jobId,
              userId: context.userId,
              status: "PENDING",
              expiresAt: {
                gt: now,
              },
            },
            data: {
              status: "CONFIRMED",
              confirmedAt: now,
            },
          });

        if (consumed.count !== 1) {
          throw new Error(
            "Photo upload reservation has already been used.",
          );
        }

        return tx.jobPhoto.create({
          data: {
            tenantId: reservation.tenantId,
            jobId: reservation.jobId,
            storageKey: reservation.storageKey,
            fileName: reservation.fileName,
            contentType: reservation.contentType,
            sizeBytes: reservation.sizeBytes,
          },
        });
      },
    );

    return {
      id: photo.id,
      jobId: photo.jobId,
      fileName: photo.fileName,
      contentType: photo.contentType,
      sizeBytes: photo.sizeBytes.toString(),
      uploadedAt: photo.uploadedAt,
    };
  } catch (confirmationError) {
    try {
      await cleanupUnregisteredUpload(reservation);
    } catch (cleanupError) {
      console.error(
        "Job photo confirmation failed:",
        confirmationError,
      );
      console.error(
        "Unregistered job photo cleanup failed:",
        cleanupError,
      );
      throw new Error(
        "Photo confirmation failed and the uploaded object could not be safely removed.",
      );
    }

    throw confirmationError;
  }
}

/**
 * Validates every registered object before allowing the completion transaction.
 */
export async function verifyJobPhotosForCompletion(
  jobIdInput: unknown,
) {
  const jobId = z.string().uuid().parse(jobIdInput);
  const { tenantId, photos } = await withAuthenticatedTenant(
    async (tx, context) => {
      await assertJobAccess(tx, context, jobId);

      const photos = await tx.jobPhoto.findMany({
        where: {
          tenantId: context.tenantId,
          jobId,
        },
        select: {
          id: true,
          storageKey: true,
          contentType: true,
          sizeBytes: true,
        },
      });

      return {
        tenantId: context.tenantId,
        photos,
      };
    },
  );

  if (photos.length < 1 || photos.length > MAX_JOB_PHOTOS) {
    throw new Error(
      `A job must have between 1 and ${MAX_JOB_PHOTOS} uploaded photos before completion.`,
    );
  }

  for (const photo of photos) {
    const contentType = JOB_PHOTO_ALLOWED_TYPES.find(
      (allowedType) => allowedType === photo.contentType,
    );

    if (
      !contentType ||
      !isExpectedStorageKey(
        photo.storageKey,
        tenantId,
        jobId,
        contentType,
      )
    ) {
      throw new Error("A registered job photo has invalid metadata.");
    }

    const { data: fileInfo, error: infoError } =
      await getSupabaseAdmin().storage
        .from(JOB_PHOTO_BUCKET)
        .info(photo.storageKey);

    if (infoError || !fileInfo) {
      throw new Error("A registered job photo is missing from storage.");
    }

    if (fileInfo.size !== Number(photo.sizeBytes)) {
      throw new Error("A registered job photo has an invalid file size.");
    }

    const { data: fileBlob, error: downloadError } =
      await getSupabaseAdmin().storage
        .from(JOB_PHOTO_BUCKET)
        .download(photo.storageKey);

    if (downloadError || !fileBlob) {
      throw new Error("A registered job photo could not be inspected.");
    }

    await validateJobPhotoBlob(
      fileBlob,
      photo.sizeBytes,
      contentType,
      fileInfo.metadata?.mimetype,
    );
  }

  return photos.map((photo) => photo.id);
}

/**
 * Releases an unconfirmed upload when a user removes or retries it.
 */
export async function releaseJobPhotoUploadReservation(
  input: unknown,
) {
  const data = confirmUploadSchema.parse(input);
  const reservation = await withAuthenticatedTenant(
    async (tx, context) => {
      const currentReservation =
        await tx.jobPhotoUploadReservation.findFirst({
          where: {
            id: data.reservationId,
            tenantId: context.tenantId,
            jobId: data.jobId,
            userId: context.userId,
          },
        });

      if (!currentReservation) {
        return null;
      }

      await assertJobAccess(tx, context, data.jobId, false);
      await lockJobForUpdate(tx, context.tenantId, data.jobId);

      const photo = await tx.jobPhoto.findFirst({
        where: {
          tenantId: context.tenantId,
          jobId: data.jobId,
          storageKey: currentReservation.storageKey,
        },
        select: {
          id: true,
        },
      });

      if (photo || currentReservation.status === "CONFIRMED") {
        return null;
      }

      if (currentReservation.status === "PENDING") {
        await tx.jobPhotoUploadReservation.updateMany({
          where: {
            id: currentReservation.id,
            tenantId: context.tenantId,
            jobId: data.jobId,
            userId: context.userId,
            status: "PENDING",
          },
          data: {
            status: "FAILED",
          },
        });
      }

      return currentReservation;
    },
  );

  if (reservation) {
    await cleanupUnregisteredUpload(reservation);
  }

  return { released: true };
}

/**
 * Returns temporary viewing URLs for authorized job photos.
 */
export async function getJobPhotoViewUrls(jobIdInput: unknown) {
  const jobId = z.string().uuid().parse(jobIdInput);

  const { tenantId, jobId: authorizedJobId } =
    await checkJobAccess(jobId, false);
  await cleanupExpiredJobPhotoReservations(authorizedJobId);

  const photos = await withAuthenticatedTenant(async (tx) => {
    return tx.jobPhoto.findMany({
      where: {
        tenantId,
        jobId: authorizedJobId,
      },
      orderBy: {
        uploadedAt: "asc",
      },
      select: {
        id: true,
        storageKey: true,
        fileName: true,
        contentType: true,
        sizeBytes: true,
        uploadedAt: true,
      },
    });
  });

  if (photos.length === 0) {
    return [];
  }

  const { data: signedPhotos, error } =
    await getSupabaseAdmin().storage
      .from(JOB_PHOTO_BUCKET)
      .createSignedUrls(
        photos.map((photo) => photo.storageKey),
        SIGNED_VIEW_URL_SECONDS,
      );

  if (error || !signedPhotos) {
    throw new Error(
      "Could not generate secure photo viewing URLs.",
    );
  }

  return photos.map((photo, index) => {
    const signedPhoto = signedPhotos[index];

    if (!signedPhoto?.signedUrl || signedPhoto.error) {
      throw new Error(
        "A secure viewing URL could not be generated for a photo.",
      );
    }

    return {
      id: photo.id,
      fileName: photo.fileName,
      contentType: photo.contentType,
      sizeBytes: photo.sizeBytes.toString(),
      uploadedAt: photo.uploadedAt,
      url: signedPhoto.signedUrl,
    };
  });
}
