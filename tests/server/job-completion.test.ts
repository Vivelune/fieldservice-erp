import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const state = {
    tenantId: "a1000000-0000-4000-8000-000000000001",
    otherTenantId: "b1000000-0000-4000-8000-000000000001",
    userId: "a2000000-0000-4000-8000-000000000001",
    jobId: "a6000000-0000-4000-8000-000000000001",
    membershipId: "a3000000-0000-4000-8000-000000000001",
    assignedToId: "a3000000-0000-4000-8000-000000000001" as string | null,
    role: "TECHNICIAN" as "OWNER" | "TECHNICIAN",
    status: "IN_PROGRESS" as string,
    completionNotes: null as string | null,
    photos: [
      { id: "c8000000-0000-4000-8000-000000000001" },
    ],
    events: [] as Array<Record<string, unknown>>,
  };

  const context = {
    userId: state.userId,
    tenantId: state.tenantId,
    get role() {
      return state.role;
    },
  };

  const tx = {
    $queryRaw: vi.fn(async () => [{ id: state.jobId }]),
    job: {
      findFirst: vi.fn(
        async ({ where }: { where: Record<string, unknown> }) => {
          if (
            where.id !== state.jobId ||
            where.tenantId !== state.tenantId
          ) {
            return null;
          }

          return {
            id: state.jobId,
            tenantId: state.tenantId,
            customerId: "a4000000-0000-4000-8000-000000000001",
            assignedToId: state.assignedToId,
            status: state.status,
            completionNotes: state.completionNotes,
          };
        },
      ),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: Record<string, unknown>;
          data: Record<string, unknown>;
        }) => {
          if (
            where.id !== state.jobId ||
            where.tenantId !== state.tenantId ||
            where.status !== state.status
          ) {
            return { count: 0 };
          }

          state.status = String(data.status);
          state.completionNotes =
            typeof data.completionNotes === "string"
              ? data.completionNotes
              : null;
          return { count: 1 };
        },
      ),
    },
    membership: {
      findFirst: vi.fn(async () => ({
        id: state.membershipId,
      })),
    },
    jobPhoto: {
      findMany: vi.fn(async () => state.photos),
    },
    outboxEvent: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.events.push(data);
        return data;
      }),
    },
  };

  const verifyJobPhotosForCompletion = vi.fn(
    async () => state.photos.map((photo) => photo.id),
  );
  const withAuthenticatedTenant = vi.fn(
    async (
      callback: (
        transaction: typeof tx,
        sessionContext: typeof context,
      ) => Promise<unknown>,
    ) => callback(tx, context),
  );

  return {
    state,
    tx,
    verifyJobPhotosForCompletion,
    withAuthenticatedTenant,
  };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/with-authenticated-tenant", () => ({
  withAuthenticatedTenant: mocks.withAuthenticatedTenant,
}));
vi.mock("@/server/jobs/job-photo-service", () => ({
  verifyJobPhotosForCompletion: mocks.verifyJobPhotosForCompletion,
}));

import { completeJobWithPhotos } from "@/server/jobs/job-completion-service";

const validInput = {
  jobId: "a6000000-0000-4000-8000-000000000001",
  completionNotes: "Replaced the damaged compressor.",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.tenantId = "a1000000-0000-4000-8000-000000000001";
  mocks.state.userId = "a2000000-0000-4000-8000-000000000001";
  mocks.state.role = "TECHNICIAN";
  mocks.state.assignedToId = mocks.state.membershipId;
  mocks.state.status = "IN_PROGRESS";
  mocks.state.completionNotes = null;
  mocks.state.photos = [
    { id: "c8000000-0000-4000-8000-000000000001" },
  ];
  mocks.state.events.length = 0;
  mocks.verifyJobPhotosForCompletion.mockImplementation(async () =>
    mocks.state.photos.map((photo) => photo.id),
  );
});

describe("job completion with verified photos", () => {
  it("rejects completion without notes before checking storage", async () => {
    await expect(
      completeJobWithPhotos({
        jobId: validInput.jobId,
        completionNotes: "  ",
      }),
    ).rejects.toThrow("Completion notes");

    expect(mocks.verifyJobPhotosForCompletion).not.toHaveBeenCalled();
  });

  it("rejects completion without registered photos", async () => {
    mocks.state.photos = [];
    mocks.verifyJobPhotosForCompletion.mockRejectedValueOnce(
      new Error("A job must have between 1 and 3 uploaded photos."),
    );

    await expect(
      completeJobWithPhotos(validInput),
    ).rejects.toThrow("between 1 and 3 uploaded photos");
    expect(mocks.tx.job.updateMany).not.toHaveBeenCalled();
  });

  it("rejects an unassigned technician", async () => {
    mocks.state.assignedToId = "b3000000-0000-4000-8000-000000000001";

    await expect(
      completeJobWithPhotos(validInput),
    ).rejects.toThrow("assigned to you");
    expect(mocks.tx.outboxEvent.create).not.toHaveBeenCalled();
  });

  it("keeps the completion transaction tenant-scoped", async () => {
    mocks.state.tenantId = mocks.state.otherTenantId;

    await expect(
      completeJobWithPhotos(validInput),
    ).rejects.toThrow("Job not found");
    expect(mocks.tx.job.updateMany).not.toHaveBeenCalled();
    expect(mocks.tx.outboxEvent.create).not.toHaveBeenCalled();
  });

  it("completes once and writes exactly one completion outbox event", async () => {
    const completed = await completeJobWithPhotos(validInput);

    expect(completed.status).toBe("COMPLETED");
    expect(completed.completionNotes).toBe(validInput.completionNotes);
    expect(mocks.state.status).toBe("COMPLETED");
    expect(mocks.state.events).toHaveLength(1);
    expect(mocks.state.events[0]).toMatchObject({
      tenantId: mocks.state.tenantId,
      eventType: "job.completed",
    });

    await expect(
      completeJobWithPhotos(validInput),
    ).rejects.toThrow("Only in-progress jobs can be completed");
    expect(mocks.state.events).toHaveLength(1);
  });
});
