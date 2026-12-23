import { NextResponse } from "next/server";
import { ZodError } from "zod";

import {
  ActiveTenantRequiredError,
  AuthenticationRequiredError,
} from "@/lib/auth/with-authenticated-tenant";

import {
  PermissionDeniedError,
} from "@/lib/auth/permissions";

import {
  InvoiceNotPayableError,
  PaymentConflictError,
  PaymentValidationError,
  recordPayment,
} from "@/server/payments/payment-recording-service";

function serializeBigInts<T>(value: T): T {
  return JSON.parse(
    JSON.stringify(value, (_key, item) =>
      typeof item === "bigint" ? item.toString() : item,
    ),
  ) as T;
}

export async function POST(request: Request) {
  try {
    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON request body." },
        { status: 400 },
      );
    }

    const result = await recordPayment(body as never);

    return NextResponse.json(
      {
        message: "Payment recorded successfully.",
        ...serializeBigInts(result),
      },
      { status: 201 },
    );
  } catch (error) {
    if (
      error instanceof ZodError ||
      error instanceof PaymentValidationError
    ) {
      return NextResponse.json(
        {
          error:
            error instanceof ZodError
              ? error.issues[0]?.message
              : error.message,
        },
        { status: 400 },
      );
    }

    if (error instanceof AuthenticationRequiredError) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 },
      );
    }

    if (
      error instanceof ActiveTenantRequiredError ||
      error instanceof PermissionDeniedError
    ) {
      return NextResponse.json(
        { error: error.message },
        { status: 403 },
      );
    }

    if (error instanceof InvoiceNotPayableError) {
      const status =
        error.message === "Invoice not found." ? 404 : 409;

      return NextResponse.json(
        { error: error.message },
        { status },
      );
    }

    if (error instanceof PaymentConflictError) {
      return NextResponse.json(
        { error: error.message },
        { status: 409 },
      );
    }

    console.error("Payment recording failed:", error);

    return NextResponse.json(
      { error: "An unexpected error occurred while recording payment." },
      { status: 500 },
    );
  }
}