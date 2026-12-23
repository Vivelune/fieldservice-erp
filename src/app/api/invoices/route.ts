
import { ZodError } from "zod";

import {
  ActiveTenantRequiredError,
  AuthenticationRequiredError,
} from "@/lib/auth/with-authenticated-tenant";

import { createDraftInvoice } from "@/server/invoices/invoice-generation-service";

function serializeInvoice(value: unknown): unknown {
  return JSON.parse(
    JSON.stringify(value, (_key, item) =>
      typeof item === "bigint" ? item.toString() : item,
    ),
  );
}

export async function POST(request: Request) {
  try {
    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return Response.json(
        { error: "Invalid JSON request body." },
        { status: 400 },
      );
    }

    const invoice = await createDraftInvoice(body);

    return Response.json(
      {
        message: "Draft invoice created successfully.",
        invoice: serializeInvoice(invoice),
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof ZodError) {
      return Response.json(
        {
          error: "Invoice validation failed.",
          details: error.issues,
        },
        { status: 400 },
      );
    }

    if (error instanceof AuthenticationRequiredError) {
      return Response.json(
        { error: error.message },
        { status: 401 },
      );
    }

    if (error instanceof ActiveTenantRequiredError) {
      return Response.json(
        { error: error.message },
        { status: 403 },
      );
    }

    if (error instanceof Error) {
      if (error.message.toLowerCase().includes("permission")) {
        return Response.json(
          { error: error.message },
          { status: 403 },
        );
      }

      if (
        error.message.includes("already has invoice") ||
        error.message.includes("Only completed jobs")
      ) {
        return Response.json(
          { error: error.message },
          { status: 409 },
        );
      }

      if (error.message === "Job not found.") {
        return Response.json(
          { error: error.message },
          { status: 404 },
        );
      }
    }

    console.error("Invoice creation failed:", error);

    return Response.json(
      {
        error: "An unexpected error occurred while creating the invoice.",
      },
      { status: 500 },
    );
  }
}
