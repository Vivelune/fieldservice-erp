import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

type ReservationStatus = "PENDING" | "CONFIRMED" | "FAILED";

type ReservationRecord = {
  id: string;
  tenantId: string;
  jobId: string;
  userId: string;
  storageKey: string;
  fileName: string;
  contentType: string;
  sizeBytes: bigint;
  expiresAt: Date;
  status: ReservationStatus;
  confirmedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

type PhotoRecord = {
  id: string;
  tenantId: string;
  jobId: string;
  storageKey: string;
  fileName: string;
  contentType: string;
  sizeBytes: bigint;
  uploadedAt: Date;
};

function matchesExpected(actual: unknown, expected: unknown) {
  if (typeof expected !== "object" || expected === null) {
    return actual === expected;
  }

  if ("gt" in expected) {
    const threshold = Reflect.get(expected, "gt");
    return (
      actual instanceof Date &&
      threshold instanceof Date &&
      actual > threshold
    );
  }

  if ("lte" in expected) {
    const threshold = Reflect.get(expected, "lte");
    return (
      actual instanceof Date &&
      threshold instanceof Date &&
      actual <= threshold
    );
  }

  if ("in" in expected) {
    const values = Reflect.get(expected, "in");
    return Array.isArray(values) && values.includes(actual);
  }

  return false;
}

const mocks = vi.hoisted(() => {
  const state = {
    tenantId: "a1000000-0000-4000-8000-000000000001",
    userId: "a2000000-0000-4000-8000-000000000001",
    jobId: "a6000000-0000-4000-8000-000000000001",
    reservations: [] as ReservationRecord[],
    photos: [] as PhotoRecord[],
    nextReservationId: 1,
    nextPhotoId: 1,
    lockQueries: [] as string[],
    fileInfo: {
      size: 3,
      metadata: {
        mimetype: "image/jpeg",
      },
    },
    missingObject: false,
    fileBytes: new Uint8Array([0xff, 0xd8, 0xff]),
  };

  const context = {
    userId: state.userId,
    tenantId: state.tenantId,
    role: "OWNER" as "OWNER" | "TECHNICIAN",
  };

  const job = {
    id: state.jobId,
    tenantId: state.tenantId,
    assignedToId: null,
    status: "IN_PROGRESS",
  };

  const tx = {
    $queryRaw: vi.fn(
      async (strings: TemplateStringsArray) => {
        state.lockQueries.push(strings.join(""));
        return [{ id: state.jobId }];
      },
    ),
    job: {
      findFirst: vi.fn(async () => job),
    },
    membership: {
      findFirst: vi.fn(async () => null),
    },
    jobPhoto: {
      count: vi.fn(
        async ({
          where,
        }: {
          where: { tenantId: string; jobId: string };
        }) =>
          state.photos.filter(
            (photo) =>
              photo.tenantId === where.tenantId &&
              photo.jobId === where.jobId,
          ).length,
      ),
      findFirst: vi.fn(
        async ({
          where,
        }: {
          where: {
            tenantId: string;
            jobId: string;
            storageKey: string;
          };
        }) =>
          state.photos.find(
            (photo) =>
              photo.tenantId === where.tenantId &&
              photo.jobId === where.jobId &&
              photo.storageKey === where.storageKey,
          ) ?? null,
      ),
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: {
            tenantId: string;
            jobId: string;
            storageKey?: { in: string[] };
          };
        }) =>
          state.photos.filter(
            (photo) =>
              photo.tenantId === where.tenantId &&
              photo.jobId === where.jobId &&
              (!where.storageKey ||
                where.storageKey.in.includes(photo.storageKey)),
          ),
      ),
      create: vi.fn(
        async ({
          data,
        }: {
          data: Omit<PhotoRecord, "id" | "uploadedAt">;
        }) => {
          const photo: PhotoRecord = {
            ...data,
            id: `c8000000-0000-4000-8000-${String(
              state.nextPhotoId++,
            ).padStart(12, "0")}`,
            uploadedAt: new Date(),
          };
          state.photos.push(photo);
          return photo;
        },
      ),
    },
    jobPhotoUploadReservation: {
      count: vi.fn(
        async ({
          where,
        }: {
          where: {
            tenantId: string;
            jobId: string;
            status: ReservationStatus;
            expiresAt: { gt: Date };
          };
        }) =>
          state.reservations.filter(
            (reservation) =>
              reservation.tenantId === where.tenantId &&
              reservation.jobId === where.jobId &&
              reservation.status === where.status &&
              reservation.expiresAt > where.expiresAt.gt,
          ).length,
      ),
      create: vi.fn(
        async ({
          data,
        }: {
          data: Omit<
            ReservationRecord,
            "id" | "status" | "confirmedAt" | "createdAt" | "updatedAt"
          >;
        }) => {
          const now = new Date();
          const reservation: ReservationRecord = {
            ...data,
            id: `c7000000-0000-4000-8000-${String(
              state.nextReservationId++,
            ).padStart(12, "0")}`,
            status: "PENDING",
            confirmedAt: null,
            createdAt: now,
            updatedAt: now,
          };
          state.reservations.push(reservation);
          return reservation;
        },
      ),
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: {
            tenantId: string;
            jobId: string;
            status: { in: ReservationStatus[] };
            expiresAt: { lte: Date };
          };
        }) =>
          state.reservations.filter(
            (reservation) =>
              reservation.tenantId === where.tenantId &&
              reservation.jobId === where.jobId &&
              where.status.in.includes(reservation.status) &&
              reservation.expiresAt <= where.expiresAt.lte,
          ),
      ),
      findFirst: vi.fn(
        async ({
          where,
        }: {
          where: Record<string, unknown>;
        }) =>
          state.reservations.find((reservation) =>
            Object.entries(where).every(([key, expected]) => {
              const actual = Reflect.get(reservation, key);
              return matchesExpected(actual, expected);
            }),
          ) ?? null,
      ),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: Record<string, unknown>;
          data: Partial<ReservationRecord>;
        }) => {
          const reservations = state.reservations.filter((item) =>
            Object.entries(where).every(([key, expected]) => {
              const actual = Reflect.get(item, key);
              return matchesExpected(actual, expected);
            }),
          );

          for (const reservation of reservations) {
            Object.assign(reservation, data, {
              updatedAt: new Date(),
            });
          }

          return { count: reservations.length };
        },
      ),
      deleteMany: vi.fn(
        async ({
          where,
        }: {
          where: {
            id: { in: string[] };
          };
        }) => {
          const beforeCount = state.reservations.length;
          const ids = new Set(where.id.in);
          state.reservations = state.reservations.filter(
            (reservation) => !ids.has(reservation.id),
          );
          return {
            count: beforeCount - state.reservations.length,
          };
        },
      ),
    },
  };

  let jobLockTail = Promise.resolve();

  const withAuthenticatedTenant = vi.fn(
    async (
      callback: (
        transaction: typeof tx,
        sessionContext: typeof context,
      ) => Promise<unknown>,
    ) => {
      let releaseJobLock: () => void = () => {};
      const transaction = {
        ...tx,
        $queryRaw: vi.fn(
          async (strings: TemplateStringsArray) => {
            const query = strings.join("");

            if (query.includes("FOR UPDATE")) {
              const previous = jobLockTail;
              jobLockTail = new Promise<void>((resolve) => {
                releaseJobLock = resolve;
              });
              await previous;
              state.lockQueries.push(query);
            }

            return [{ id: state.jobId }];
          },
        ),
      };

      try {
        return await callback(transaction, context);
      } finally {
        releaseJobLock();
      }
    },
  );

  const storage = {
    createSignedUploadUrl: vi.fn(async () => ({
      data: {
        token: "upload-token",
        signedUrl: "https://storage.example/upload?token=upload-token",
      },
      error: null,
    })),
    createSignedUrls: vi.fn(async (keys: string[]) => ({
      data: keys.map(() => ({
        signedUrl: "https://storage.example/private-photo?token=short-lived",
        error: null,
      })),
      error: null,
    })),
    info: vi.fn(async () => ({
      data: state.missingObject ? null : state.fileInfo,
      error: state.missingObject ? new Error("Missing") : null,
    })),
    download: vi.fn(async () => ({
      data: new Blob([Uint8Array.from(state.fileBytes)]),
      error: null,
    })),
    remove: vi.fn(async () => ({
      data: [],
      error: null,
    })),
  };

  return {
    state,
    context,
    tx,
    storage,
    withAuthenticatedTenant,
    resetTransactionTail: () => {
      jobLockTail = Promise.resolve();
    },
  };
});

vi.mock("server-only", () => ({}));

vi.mock("@/lib/auth/with-authenticated-tenant", () => ({
  withAuthenticatedTenant: mocks.withAuthenticatedTenant,
}));

vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdmin: () => ({
    storage: {
      from: () => mocks.storage,
    },
  }),
}));

import {
  confirmJobPhotoUpload,
  cleanupExpiredJobPhotoReservations,
  createJobPhotoUploadUrl,
  getJobPhotoViewUrls,
  releaseJobPhotoUploadReservation,
  verifyJobPhotosForCompletion,
} from "@/server/jobs/job-photo-service";

const uploadInput = {
  jobId: "a6000000-0000-4000-8000-000000000001",
  fileName: "before.jpg",
  contentType: "image/jpeg",
  sizeBytes: 3,
};

beforeEach(async () => {
  vi.clearAllMocks();
  mocks.resetTransactionTail();
  mocks.context.userId = "a2000000-0000-4000-8000-000000000001";
  mocks.context.tenantId = "a1000000-0000-4000-8000-000000000001";
  mocks.context.role = "OWNER";
  mocks.state.reservations.length = 0;
  mocks.state.photos.length = 0;
  mocks.state.nextReservationId = 1;
  mocks.state.nextPhotoId = 1;
  mocks.state.lockQueries.length = 0;
  mocks.state.fileInfo = {
    size: 3,
    metadata: {
      mimetype: "image/jpeg",
    },
  };
  mocks.state.missingObject = false;
  mocks.state.fileBytes = await sharp({
    create: {
      width: 1,
      height: 1,
      channels: 3,
      background: { r: 0, g: 0, b: 0 },
    },
  })
    .jpeg()
    .toBuffer();
  mocks.state.fileInfo.size = mocks.state.fileBytes.byteLength;
  uploadInput.sizeBytes = mocks.state.fileBytes.byteLength;
});

describe("job photo upload reservations", () => {
  it("serializes concurrent reservations and never reserves more than three slots", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        createJobPhotoUploadUrl(uploadInput),
      ),
    );

    expect(
      results.filter((result) => result.status === "fulfilled"),
    ).toHaveLength(3);
    expect(
      results.filter((result) => result.status === "rejected"),
    ).toHaveLength(2);
    expect(
      mocks.state.reservations.filter(
        (reservation) => reservation.status === "PENDING",
      ),
    ).toHaveLength(3);
    expect(mocks.state.lockQueries).toHaveLength(10);
    expect(mocks.state.lockQueries[0]).toContain("FOR UPDATE");
  });

  it("counts active reservations together with confirmed photos", async () => {
    mocks.state.photos.push({
      id: "c8000000-0000-4000-8000-000000000001",
      tenantId: mocks.context.tenantId,
      jobId: uploadInput.jobId,
      storageKey: "existing-photo",
      fileName: "existing.jpg",
      contentType: "image/jpeg",
      sizeBytes: BigInt(3),
      uploadedAt: new Date(),
    });
    mocks.state.photos.push({
      id: "c8000000-0000-4000-8000-000000000002",
      tenantId: mocks.context.tenantId,
      jobId: uploadInput.jobId,
      storageKey: "another-existing-photo",
      fileName: "another-existing.jpg",
      contentType: "image/jpeg",
      sizeBytes: BigInt(3),
      uploadedAt: new Date(),
    });
    mocks.state.reservations.push({
      id: "c7000000-0000-4000-8000-000000000001",
      tenantId: mocks.context.tenantId,
      jobId: uploadInput.jobId,
      userId: mocks.context.userId,
      storageKey: "reserved-photo",
      fileName: "reserved.jpg",
      contentType: "image/jpeg",
      sizeBytes: BigInt(3),
      expiresAt: new Date(Date.now() + 60_000),
      status: "PENDING",
      confirmedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(
      createJobPhotoUploadUrl(uploadInput),
    ).rejects.toThrow("maximum of 3 photos");

    expect(
      mocks.storage.createSignedUploadUrl,
    ).not.toHaveBeenCalled();
  });

  it("rejects expired reservations and cleans up their uploaded object", async () => {
    const reservation = await createPendingReservation({
      expiresAt: new Date(Date.now() - 1_000),
    });

    await expect(
      confirmJobPhotoUpload({
        jobId: uploadInput.jobId,
        reservationId: reservation.id,
      }),
    ).rejects.toThrow("reservation has expired");

    expect(reservation.status).toBe("FAILED");
    expect(mocks.storage.remove).toHaveBeenCalledWith([
      reservation.storageKey,
    ]);
  });

  it("keeps a repeated confirmation idempotent without duplicating a registered photo", async () => {
    const reservation = await createPendingReservation({
      status: "CONFIRMED",
    });
    mocks.state.photos.push({
      id: "c8000000-0000-4000-8000-000000000001",
      tenantId: reservation.tenantId,
      jobId: reservation.jobId,
      storageKey: reservation.storageKey,
      fileName: reservation.fileName,
      contentType: reservation.contentType,
      sizeBytes: reservation.sizeBytes,
      uploadedAt: new Date(),
    });

    const confirmedPhoto = await confirmJobPhotoUpload({
      jobId: reservation.jobId,
      reservationId: reservation.id,
    });

    expect(confirmedPhoto.id).toBe(
      "c8000000-0000-4000-8000-000000000001",
    );
    expect(mocks.state.photos).toHaveLength(1);
    expect(mocks.storage.remove).not.toHaveBeenCalled();
  });

  it("does not expose or clean up another user's reservation", async () => {
    const reservation = await createPendingReservation();
    mocks.context.userId = "b2000000-0000-4000-8000-000000000001";

    await expect(
      confirmJobPhotoUpload({
        jobId: reservation.jobId,
        reservationId: reservation.id,
      }),
    ).rejects.toThrow("reservation not found");

    expect(mocks.storage.info).not.toHaveBeenCalled();
    expect(mocks.storage.remove).not.toHaveBeenCalled();
  });

  it("rejects a reservation requested for a different job", async () => {
    const reservation = await createPendingReservation();

    await expect(
      confirmJobPhotoUpload({
        jobId: "b6000000-0000-4000-8000-000000000001",
        reservationId: reservation.id,
      }),
    ).rejects.toThrow("reservation not found");

    expect(mocks.storage.info).not.toHaveBeenCalled();
    expect(mocks.storage.remove).not.toHaveBeenCalled();
  });

  it("rejects a reservation from another tenant", async () => {
    const reservation = await createPendingReservation();
    mocks.context.tenantId = "b1000000-0000-4000-8000-000000000001";

    await expect(
      confirmJobPhotoUpload({
        jobId: reservation.jobId,
        reservationId: reservation.id,
      }),
    ).rejects.toThrow("reservation not found");

    expect(mocks.storage.info).not.toHaveBeenCalled();
    expect(mocks.storage.remove).not.toHaveBeenCalled();
  });

  it("consumes a valid reservation atomically with photo registration", async () => {
    const reservation = await createPendingReservation();

    expect(reservation).toMatchObject({
      tenantId: mocks.context.tenantId,
      jobId: uploadInput.jobId,
      userId: mocks.context.userId,
      fileName: uploadInput.fileName,
      contentType: uploadInput.contentType,
      sizeBytes: BigInt(uploadInput.sizeBytes),
      status: "PENDING",
    });
    expect(reservation.expiresAt.getTime()).toBeGreaterThan(
      Date.now(),
    );

    const photo = await confirmJobPhotoUpload({
      jobId: reservation.jobId,
      reservationId: reservation.id,
    });

    expect(reservation.status).toBe("CONFIRMED");
    expect(reservation.confirmedAt).toBeInstanceOf(Date);
    expect(mocks.state.photos).toHaveLength(1);
    expect(mocks.state.photos[0].storageKey).toBe(
      reservation.storageKey,
    );
    expect(photo.fileName).toBe(reservation.fileName);
    expect(mocks.storage.remove).not.toHaveBeenCalled();
  });

  it("marks invalid uploaded objects failed and removes them", async () => {
    const reservation = await createPendingReservation();
    mocks.state.fileBytes = new Uint8Array(uploadInput.sizeBytes);

    await expect(
      confirmJobPhotoUpload({
        jobId: reservation.jobId,
        reservationId: reservation.id,
      }),
    ).rejects.toThrow("not a valid supported image");

    expect(reservation.status).toBe("FAILED");
    expect(mocks.storage.remove).toHaveBeenCalledWith([
      reservation.storageKey,
    ]);
  });

  it("rejects missing storage objects and safely releases the reservation", async () => {
    const reservation = await createPendingReservation();
    mocks.state.missingObject = true;

    await expect(
      confirmJobPhotoUpload({
        jobId: reservation.jobId,
        reservationId: reservation.id,
      }),
    ).rejects.toThrow("could not be verified");

    expect(reservation.status).toBe("FAILED");
    expect(mocks.storage.remove).toHaveBeenCalledWith([
      reservation.storageKey,
    ]);
  });

  it("rejects mismatched storage MIME metadata and removes the object", async () => {
    const reservation = await createPendingReservation();
    mocks.state.fileInfo.metadata.mimetype = "image/png";

    await expect(
      confirmJobPhotoUpload({
        jobId: reservation.jobId,
        reservationId: reservation.id,
      }),
    ).rejects.toThrow("reserved content type");

    expect(reservation.status).toBe("FAILED");
    expect(mocks.storage.remove).toHaveBeenCalledWith([
      reservation.storageKey,
    ]);
  });

  it("rejects files larger than five megabytes before reserving", async () => {
    await expect(
      createJobPhotoUploadUrl({
        ...uploadInput,
        sizeBytes: 5 * 1024 * 1024 + 1,
      }),
    ).rejects.toThrow();

    expect(mocks.state.reservations).toHaveLength(0);
    expect(mocks.storage.createSignedUploadUrl).not.toHaveBeenCalled();
  });

  it("releases a user's pending reservation and removes only its unregistered object", async () => {
    const reservation = await createPendingReservation();

    await releaseJobPhotoUploadReservation({
      jobId: reservation.jobId,
      reservationId: reservation.id,
    });

    expect(reservation.status).toBe("FAILED");
    expect(mocks.storage.remove).toHaveBeenCalledWith([
      reservation.storageKey,
    ]);
  });

  it("allows an authorized owner to view private photos through short-lived signed URLs", async () => {
    const photo = await confirmRegisteredPhoto();

    const viewUrls = await getJobPhotoViewUrls(photo.jobId);

    expect(viewUrls).toHaveLength(1);
    expect(viewUrls[0]?.url).toContain("short-lived");
    expect(mocks.storage.createSignedUrls).toHaveBeenCalledWith(
      [photo.storageKey],
      600,
    );
  });

  it("verifies registered storage objects before completion", async () => {
    const photo = await confirmRegisteredPhoto();

    await expect(
      verifyJobPhotosForCompletion(photo.jobId),
    ).resolves.toEqual([photo.id]);

    mocks.state.missingObject = true;
    await expect(
      verifyJobPhotosForCompletion(photo.jobId),
    ).rejects.toThrow("missing from storage");
  });

  it("cleans expired unregistered objects idempotently without deleting registered photos", async () => {
    const expired = await createPendingReservation();
    const registered = await createPendingReservation({
      storageKey:
        `tenants/${mocks.context.tenantId}/jobs/${uploadInput.jobId}/00000000-0000-4000-8000-000000000999.jpg`,
    });
    expired.expiresAt = new Date(Date.now() - 120_000);
    registered.expiresAt = new Date(Date.now() - 120_000);
    mocks.state.photos.push({
      id: "c8000000-0000-4000-8000-000000000009",
      tenantId: registered.tenantId,
      jobId: registered.jobId,
      storageKey: registered.storageKey,
      fileName: registered.fileName,
      contentType: registered.contentType,
      sizeBytes: registered.sizeBytes,
      uploadedAt: new Date(),
    });

    const result = await cleanupExpiredJobPhotoReservations(
      uploadInput.jobId,
    );
    const repeated = await cleanupExpiredJobPhotoReservations(
      uploadInput.jobId,
    );

    expect(result.cleanedCount).toBe(1);
    expect(repeated.cleanedCount).toBe(0);
    expect(mocks.storage.remove).toHaveBeenCalledTimes(1);
    expect(mocks.storage.remove).toHaveBeenCalledWith([
      expired.storageKey,
    ]);
    expect(mocks.state.photos).toHaveLength(1);
    expect(
      mocks.state.reservations.some(
        (reservation) => reservation.id === expired.id,
      ),
    ).toBe(false);
    expect(
      mocks.state.reservations.some(
        (reservation) => reservation.id === registered.id,
      ),
    ).toBe(true);
    expect(registered.status).toBe("FAILED");
  });
});

async function createPendingReservation(
  overrides: Partial<ReservationRecord> = {},
) {
  const result = await createJobPhotoUploadUrl(uploadInput);
  const reservation = mocks.state.reservations.find(
    (item) => item.id === result.reservationId,
  );

  if (!reservation) {
    throw new Error("The test upload reservation was not created.");
  }

  Object.assign(reservation, overrides);
  return reservation;
}

async function confirmRegisteredPhoto() {
  const reservation = await createPendingReservation();
  await confirmJobPhotoUpload({
    jobId: reservation.jobId,
    reservationId: reservation.id,
  });

  const photo = mocks.state.photos.find(
    (item) => item.storageKey === reservation.storageKey,
  );
  if (!photo) {
    throw new Error("The confirmed photo was not registered.");
  }

  return photo;
}
