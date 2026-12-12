
import "server-only";

import { z } from "zod";

import { withAuthenticatedTenant } from "@/lib/auth/with-authenticated-tenant";
import { requirePermission } from "@/lib/auth/permissions";
import { transitionJob } from "@/server/jobs/job-transitions";
import type { JobStatus } from "@/server/jobs/job-transitions";

const transitionJobSchema = z.object({
  jobId: z.string().uuid("Invalid job ID."),
  to: z.enum([
    "SCHEDULED",
    "IN_PROGRESS",
    "COMPLETED",
    "CANCELLED",
  ]),
});

export async function transitionJobStatus(input: unknown) {
  const { jobId, to } = transitionJobSchema.parse(input);

  return withAuthenticatedTenant(async (tx, context) => {
    requirePermission(context.role, "UPDATE_JOB_STATUS");

    const job = await tx.job.findFirst({
      where: {
        id: jobId,
        tenantId: context.tenantId,
      },
    });

    if (!job) {
      throw new Error("Job not found.");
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
          "You can only update jobs assigned to you.",
        );
      }
    }

    if (to === "COMPLETED") {
      throw new Error(
        "Jobs must be completed through the photo-and-notes completion workflow.",
      );
    }

    const transition = transitionJob(job, to);

    const updated = await tx.job.updateMany({
      where: {
        id: job.id,
        tenantId: context.tenantId,
        status: job.status,
      },
      data: transition,
    });

    if (updated.count !== 1) {
      throw new Error(
        "This job changed while you were updating it. Refresh and try again.",
      );
    }

    const updatedJob = await tx.job.findFirst({
      where: {
        id: job.id,
        tenantId: context.tenantId,
      },
    });

    if (!updatedJob) {
      throw new Error("Job not found.");
    }

    const eventTypes: Record<JobStatus, string> = {
      SCHEDULED: "job.scheduled",
      IN_PROGRESS: "job.started",
      COMPLETED: "job.completed",
      CANCELLED: "job.cancelled",
    };
    const eventType = eventTypes[updatedJob.status];

    await tx.outboxEvent.create({
      data: {
        tenantId: context.tenantId,
        eventType,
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
