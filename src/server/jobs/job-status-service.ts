
import "server-only";

import { z } from "zod";

import { transitionJobStatus } from "./job-transition-service";

const updateJobStatusSchema = z.object({
  jobId: z.string().uuid("Invalid job ID."),
  status: z.enum([
    "SCHEDULED",
    "IN_PROGRESS",
    "COMPLETED",
    "CANCELLED",
  ]),
});

export async function updateJobStatus(input: unknown) {
  const data = updateJobStatusSchema.parse(input);

  // Job completion must use the dedicated workflow
  // that verifies completion notes and uploaded photos.
  if (data.status === "COMPLETED") {
    throw new Error(
      "Jobs must be completed through the photo-and-notes completion workflow.",
    );
  }

  return transitionJobStatus({
    jobId: data.jobId,
    to: data.status,
  });
}
