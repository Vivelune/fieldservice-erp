
import "server-only";

import { z } from "zod";

import { withAuthenticatedTenant } from "@/lib/auth/with-authenticated-tenant";
import { requirePermission } from "@/lib/auth/permissions";
import { verifyJobPhotosForCompletion } from "@/server/jobs/job-photo-service";
import { transitionJob } from "@/server/jobs/job-transitions";

const completeJobSchema = z.object({
  jobId: z.string().uuid("Invalid job ID."),
  completionNotes: z
    .string()
    .trim()
    .min(5, "Completion notes must contain at least 5 characters.")
    .max(5000, "Completion notes are too long."),
});

export async function completeJobWithPhotos(input: unknown) {
  const { jobId, completionNotes } =
    completeJobSchema.parse(input);
  const verifiedPhotoIds = await verifyJobPhotosForCompletion(jobId);

  return withAuthenticatedTenant(async (tx, context) => {
    requirePermission(context.role, "UPDATE_JOB_STATUS");

    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM jobs
      WHERE tenant_id = ${context.tenantId}::uuid
        AND id = ${jobId}::uuid
      FOR UPDATE
    `;

    const job = await tx.job.findFirst({
      where: {
        id: jobId,
        tenantId: context.tenantId,
      },
    });

    if (!job) {
      throw new Error("Job not found.");
    }

    if (job.status !== "IN_PROGRESS") {
      throw new Error("Only in-progress jobs can be completed.");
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
          "You can only complete jobs assigned to you.",
        );
      }
    }

    const currentPhotos = await tx.jobPhoto.findMany({
      where: {
        tenantId: context.tenantId,
        jobId,
      },
      select: {
        id: true,
      },
    });

    const verifiedPhotoSet = new Set(verifiedPhotoIds);
    if (
      currentPhotos.length < 1 ||
      currentPhotos.length > 3 ||
      currentPhotos.length !== verifiedPhotoSet.size ||
      currentPhotos.some((photo) => !verifiedPhotoSet.has(photo.id))
    ) {
      throw new Error(
        "The job photos changed while you were completing it. Refresh and try again.",
      );
    }

    const transition = transitionJob(job, "COMPLETED");

    const updated = await tx.job.updateMany({
      where: {
        id: jobId,
        tenantId: context.tenantId,
        status: "IN_PROGRESS",
      },
      data: {
        ...transition,
        completionNotes,
      },
    });

    if (updated.count !== 1) {
      throw new Error(
        "This job changed while you were completing it. Refresh and try again.",
      );
    }

    const updatedJob = await tx.job.findFirst({
      where: {
        id: jobId,
        tenantId: context.tenantId,
      },
    });

    if (!updatedJob) {
      throw new Error("Job not found.");
    }

    await tx.outboxEvent.create({
      data: {
        tenantId: context.tenantId,
        eventType: "job.completed",
        payload: {
          jobId: updatedJob.id,
          customerId: updatedJob.customerId,
          previousStatus: job.status,
          newStatus: updatedJob.status,
          changedBy: context.userId,
        },
      },
    });

    return updatedJob;
  });
}
