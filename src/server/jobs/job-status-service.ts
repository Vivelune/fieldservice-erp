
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

  return transitionJobStatus({
    jobId: data.jobId,
    to: data.status,
  });
}
