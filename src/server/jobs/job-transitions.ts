

import "server-only";

import type { Job } from "@/generated/prisma/client";

export type JobStatus =
  | "SCHEDULED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED";

export type JobTransitionData = {
  status: JobStatus;
  startedAt?: Date;
  completedAt?: Date;
  cancelledAt?: Date;
};

/**
 * Validates and prepares a legal job status transition.
 * All job status changes must use this function.
 */
export function transitionJob(
  job: Pick<Job, "status">,
  to: JobStatus,
): JobTransitionData {
  const allowedTransitions: Record<JobStatus, JobStatus[]> = {
    SCHEDULED: ["IN_PROGRESS", "CANCELLED"],
    IN_PROGRESS: ["COMPLETED", "CANCELLED"],
    COMPLETED: [],
    CANCELLED: [],
  };

  const currentStatus = job.status as JobStatus;

  if (!allowedTransitions[currentStatus].includes(to)) {
    throw new Error(
      `Invalid job transition: ${currentStatus} cannot be changed to ${to}.`,
    );
  }

  const now = new Date();

  switch (to) {
    case "IN_PROGRESS":
      return {
        status: to,
        startedAt: now,
      };

    case "COMPLETED":
      return {
        status: to,
        completedAt: now,
      };

    case "CANCELLED":
      return {
        status: to,
        cancelledAt: now,
      };

    default:
      throw new Error("Unsupported job status transition.");
  }
}
