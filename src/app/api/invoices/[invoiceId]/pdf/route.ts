import {
  ActiveTenantRequiredError,
  AuthenticationRequiredError,
} from "@/lib/auth/with-authenticated-tenant";

import { PermissionDeniedError } from "@/lib/auth/permissions";

import {
  InvoicePdfNotFoundError,
  getInvoicePdfData,
} from "@/server/invoices/invoice-pdf-service";
import {
  InvoicePdfRequestError,
  requestInvoicePdf,
} from "@/server/invoices/invoice-pdf-request-service";

interface RouteContext {
  params: Promise<{
    invoiceId: string;
  }>;
}

export async function GET(
  _request: Request,
  { params }: RouteContext,
) {
  try {
    const { invoiceId } = await params;

    const invoiceData = await getInvoicePdfData(invoiceId);

    return Response.json(
      {
        message: "Invoice PDF data retrieved successfully.",
        data: invoiceData,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "private, no-store",
        },
      },
    );
  } catch (error) {
    if (
      error instanceof AuthenticationRequiredError
    ) {
      return Response.json(
        { error: error.message },
        { status: 401 },
      );
    }

    if (
      error instanceof ActiveTenantRequiredError ||
      error instanceof PermissionDeniedError
    ) {
      return Response.json(
        { error: error.message },
        { status: 403 },
      );
    }

    if (error instanceof InvoicePdfNotFoundError) {
      return Response.json(
        { error: error.message },
        { status: 404 },
      );
    }

    console.error("Invoice PDF data retrieval failed:", error);

    return Response.json(
      {
        error: "Unable to retrieve invoice PDF data.",
      },
      { status: 500 },
    );
  }
}

export async function POST(
  _request: Request,
  { params }: RouteContext,
) {
  try {
    const { invoiceId } = await params;
    const result = await requestInvoicePdf(invoiceId);

    return Response.json(
      {
        message: result.requested
          ? "Invoice PDF generation requested."
          : "Invoice PDF generation is already in progress or complete.",
        ...result,
      },
      {
        status: 202,
        headers: {
          "Cache-Control": "private, no-store",
        },
      },
    );
  } catch (error) {
    if (
      error instanceof AuthenticationRequiredError
    ) {
      return Response.json(
        { error: error.message },
        { status: 401 },
      );
    }

    if (
      error instanceof ActiveTenantRequiredError ||
      error instanceof PermissionDeniedError
    ) {
      return Response.json(
        { error: error.message },
        { status: 403 },
      );
    }

    if (error instanceof InvoicePdfRequestError) {
      const status =
        error.message === "Invoice not found." ? 404 : 409;

      return Response.json(
        { error: error.message },
        { status },
      );
    }

    console.error("Invoice PDF request failed:", error);

    return Response.json(
      { error: "Unable to request invoice PDF generation." },
      { status: 500 },
    );
  }
}