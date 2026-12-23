import {
  ActiveTenantRequiredError,
  AuthenticationRequiredError,
} from "@/lib/auth/with-authenticated-tenant";
import { PermissionDeniedError } from "@/lib/auth/permissions";
import {
  IssueInvoiceError,
  issueInvoice,
} from "@/server/invoices/issue-invoice-service";

interface RouteContext {
  params: Promise<{ invoiceId: string }>;
}

export async function POST(
  _request: Request,
  { params }: RouteContext,
) {
  try {
    const { invoiceId } = await params;
    const result = await issueInvoice(invoiceId);

    return Response.json(
      {
        message: result.issued
          ? "Invoice issued successfully."
          : "Invoice was already issued.",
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
    if (error instanceof AuthenticationRequiredError) {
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

    if (error instanceof IssueInvoiceError) {
      const status =
        error.message === "Invoice not found." ? 404 : 409;

      return Response.json(
        { error: error.message },
        { status },
      );
    }

    console.error("Invoice issue request failed:", error);

    return Response.json(
      { error: "Unable to issue invoice." },
      { status: 500 },
    );
  }
}
