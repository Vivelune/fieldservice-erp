import {
  verifyInternalWorkerRequest,
} from "@/lib/auth/verify-internal-worker";

import {
  InvoicePdfWorkerNotFoundError,
  InvoicePdfWorkerUnavailableError,
  getInvoicePdfDataForWorker,
} from "@/server/invoices/invoice-pdf-worker-service";

import {
  generateInvoiceHtml,
} from "@/server/invoices/invoice-pdf-html";
import {
  getInvoicePdfStorageKey,
} from "@/server/invoices/invoice-pdf-storage";

interface RouteContext {
  params: Promise<{
    invoiceId: string;
  }>;
}

export async function GET(
  request: Request,
  { params }: RouteContext,
) {
  try {
    // Authenticate the trusted background worker.
    if (!verifyInternalWorkerRequest(request)) {
      return Response.json(
        { error: "Unauthorized worker request." },
        { status: 401 },
      );
    }

    // Read tenant ID supplied by the authenticated worker.
    const tenantId = request.headers.get("x-tenant-id");

    if (!tenantId) {
      return Response.json(
        { error: "Tenant ID is required." },
        { status: 400 },
      );
    }

    const { invoiceId } = await params;

    // Retrieve tenant-scoped invoice data.
    const invoiceData = await getInvoicePdfDataForWorker(
      tenantId,
      invoiceId,
    );

    // Convert invoice data into printable HTML.
    const html = generateInvoiceHtml(invoiceData);

    return Response.json(
      {
        html,
        storageKey: getInvoicePdfStorageKey(tenantId, invoiceId),
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "private, no-store",
        },
      },
    );
  } catch (error) {
    if (error instanceof InvoicePdfWorkerNotFoundError) {
      return Response.json(
        { error: error.message },
        { status: 404 },
      );
    }

    if (error instanceof InvoicePdfWorkerUnavailableError) {
      return Response.json(
        { error: error.message },
        { status: 409 },
      );
    }

    console.error("Internal invoice PDF data request failed:", error);

    return Response.json(
      { error: "Unable to prepare invoice PDF." },
      { status: 500 },
    );
  }
}