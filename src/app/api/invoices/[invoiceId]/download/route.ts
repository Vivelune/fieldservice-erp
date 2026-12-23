import {
  ActiveTenantRequiredError,
  AuthenticationRequiredError,
} from "@/lib/auth/with-authenticated-tenant";
import { PermissionDeniedError } from "@/lib/auth/permissions";
import {
  InvoicePdfDownloadNotReadyError,
  createInvoicePdfDownloadUrl,
} from "@/server/invoices/invoice-pdf-download-service";
import {
  InvoicePdfNotFoundError,
} from "@/server/invoices/invoice-pdf-service";

interface RouteContext {
  params: Promise<{ invoiceId: string }>;
}

export async function GET(
  _request: Request,
  { params }: RouteContext,
) {
  try {
    const { invoiceId } = await params;
    const url = await createInvoicePdfDownloadUrl(invoiceId);

    return new Response(null, {
      status: 302,
      headers: {
        Location: url,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) {
      return Response.json({ error: error.message }, { status: 401 });
    }

    if (
      error instanceof ActiveTenantRequiredError ||
      error instanceof PermissionDeniedError
    ) {
      return Response.json({ error: error.message }, { status: 403 });
    }

    if (error instanceof InvoicePdfNotFoundError) {
      return Response.json({ error: error.message }, { status: 404 });
    }

    if (error instanceof InvoicePdfDownloadNotReadyError) {
      return Response.json({ error: error.message }, { status: 409 });
    }

    console.error("Invoice PDF download URL creation failed:", error);

    return Response.json(
      { error: "Unable to download invoice PDF." },
      { status: 500 },
    );
  }
}
