
"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { transitionJobAction } from "./actions";

type JobStatus =
  | "SCHEDULED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED";

type Props = {
  jobId: string;
  status: JobStatus;
};

const nextStatuses: Record<JobStatus, JobStatus[]> = {
  SCHEDULED: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};

export default function JobStatusControl({
  jobId,
  status,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState("");

  function updateStatus(nextStatus: JobStatus) {
    setMessage("");

    if (nextStatus === "COMPLETED") {
      setMessage("Opening the completion workflow...");
      router.push(`/jobs/${jobId}#complete-job`);
      return;
    }

    startTransition(async () => {
      const result = await transitionJobAction({
        jobId,
        to: nextStatus,
      });

      if (!result.success) {
        setMessage(result.error ?? "Unable to update job status.");
        return;
      }

      setMessage("Job status updated.");
      router.refresh();
    });
  }

  const availableStatuses = nextStatuses[status];

  if (availableStatuses.length === 0) {
    return (
      <span className="text-xs text-muted-foreground">
        No further changes
      </span>
    );
  }

  return (
    <div className="flex min-w-36 flex-col gap-2">
      <select
        aria-label="Change job status"
        disabled={isPending}
        defaultValue=""
        onChange={(event) => {
          const value = event.target.value as JobStatus;

          if (value) {
            updateStatus(value);
            event.target.value = "";
          }
        }}
        className="h-9 rounded-md border bg-background px-2 text-xs"
      >
        <option value="" disabled>
          {isPending ? "Updating..." : "Change status"}
        </option>

        {availableStatuses.map((nextStatus) => (
          <option key={nextStatus} value={nextStatus}>
            {nextStatus.replaceAll("_", " ")}
          </option>
        ))}
      </select>

      {message && (
        <p
          role="status"
          className="text-xs text-muted-foreground"
        >
          {message}
        </p>
      )}
    </div>
  );
}
