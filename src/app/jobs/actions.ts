
"use server";

import { revalidatePath } from "next/cache";
import { ZodError } from "zod";

import { createJob } from "@/server/jobs/job-service";
import { completeJobWithPhotos } from "@/server/jobs/job-completion-service";
import { transitionJobStatus } from "@/server/jobs/job-transition-service";

type ActionResult = {
  success: boolean;
  message: string;
  fieldErrors?: Record<string, string[]>;

};


export async function transitionJobAction(input: unknown) {
  try {
    const job = await transitionJobStatus(input);

    revalidatePath("/jobs");

    return {
      success: true,
      job,
    };
  } catch (error) {
    if (error instanceof Error) {
      return {
        success: false,
        error: error.message,
      };
    }

    return {
      success: false,
      error: "Unable to update job status.",
    };
  }
}


export async function createJobAction(
  input: unknown,
): Promise<ActionResult> {
  try {
    await createJob(input);

    revalidatePath("/jobs");

    return {
      success: true,
      message: "Job created successfully.",
    };
  } catch (error) {
    if (error instanceof ZodError) {
      const fieldErrors: Record<string, string[]> = {};

      for (const issue of error.issues) {
        const field = String(issue.path[0] ?? "form");
        fieldErrors[field] ??= [];
        fieldErrors[field].push(issue.message);
      }

      return {
        success: false,
        message: "Please correct the highlighted information.",
        fieldErrors,
      };
    }

    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Something went wrong. Please try again.",
    };
  }
}

export async function completeJobAction(input: unknown) {
  try {
    const job = await completeJobWithPhotos(input);

    revalidatePath("/jobs");
    revalidatePath(`/jobs/${job.id}`);

    return {
      success: true,
      message: "Job completed successfully.",
    };
  } catch (error) {
    if (error instanceof ZodError) {
      return {
        success: false,
        message: error.issues[0]?.message ?? "Invalid completion details.",
      };
    }

    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to complete this job.",
    };
  }
}
