
"use server";

import { revalidatePath } from "next/cache";
import { ZodError } from "zod";

import {
  createCustomer,
  updateCustomer,
} from "@/server/customers/customer-service";

type ActionResult = {
  success: boolean;
  message: string;
  fieldErrors?: Record<string, string[]>;
};

function handleError(error: unknown): ActionResult {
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

export async function createCustomerAction(
  input: unknown,
): Promise<ActionResult> {
  try {
    await createCustomer(input);
    revalidatePath("/customers");

    return {
      success: true,
      message: "Customer created successfully.",
    };
  } catch (error) {
    return handleError(error);
  }
}

export async function updateCustomerAction(
  input: unknown,
): Promise<ActionResult> {
  try {
    await updateCustomer(input);
    revalidatePath("/customers");

    return {
      success: true,
      message: "Customer updated successfully.",
    };
  } catch (error) {
    return handleError(error);
  }
}
