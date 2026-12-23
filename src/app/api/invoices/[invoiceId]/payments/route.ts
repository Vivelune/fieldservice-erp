import { NextResponse } from "next/server";

import {
  ActiveTenantRequiredError,
  AuthenticationRequiredError,
} from "@/lib/auth/with-authenticated-tenant";

import { PermissionDeniedError } from "@/lib/auth/permissions";

import {
  getInvoicePaymentHistory,
  InvoicePaymentHistoryNotFoundError,
} from "@/server/payments/payment-history-service";

type RouteContext = {
  params: Promise<{
    invoiceId: string;
  }>;
};

function serializeBigInts<T>(value: T): T {
  return JSON.parse(
    JSON.stringify(value, (_key, item) =>
      typeof item === "bigint" ? item.toString() : item,
    ),
  ) as T;
}

export async function GET(
  _request: Request,
  { params }: RouteContext,
) {
  try {
    const { invoiceId } = await params;

    const result = await getInvoicePaymentHistory(invoiceId);

    return NextResponse.json(
      serializeBigInts(result),
      { status: 200 },
    );
  } catch (error) {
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

    if (error instanceof InvoicePaymentHistoryNotFoundError) {
      return NextResponse.json(
        { error: error.message },
        { status: 404 },
      );
    }

    if (
      error instanceof Error &&
      error.message === "Invalid invoice ID."
    ) {
      return NextResponse.json(
        { error: error.message },
        { status: 400 },
      );
    }

    console.error("Payment history request failed:", error);

    return NextResponse.json(
      { error: "Unable to retrieve payment history." },
      { status: 500 },
    );
  }
}