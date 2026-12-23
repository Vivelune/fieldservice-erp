import {
  verifyInternalWorkerRequest,
} from "@/lib/auth/verify-internal-worker";

import {
  withSystemTenant,
} from "@/lib/tenancy/with-tenant";

interface RouteContext {
  params: Promise<{
    invoiceId: string;
  }>;
}

interface CompletionRequest {
  storageKey?: string;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  { params }: RouteContext,
) {
  try {
    // Authenticate the internal PDF worker.
    if (!verifyInternalWorkerRequest(request)) {
      return Response.json(
        { error: "Unauthorized worker request." },
        { status: 401 },
      );
    }

    const tenantId = request.headers.get("x-tenant-id");

    if (!tenantId || !UUID_REGEX.test(tenantId)) {
      return Response.json(
        { error: "A valid tenant ID is required." },
        { status: 400 },
      );
    }

    const { invoiceId } = await params;

    if (!UUID_REGEX.test(invoiceId)) {
      return Response.json(
        { error: "Invalid invoice ID." },
        { status: 400 },
      );
    }

    let body: CompletionRequest;

    try {
      body = (await request.json()) as CompletionRequest;
    } catch {
      return Response.json(
        { error: "Invalid JSON request body." },
        { status: 400 },
      );
    }

    const storageKey = body.storageKey;

    if (
      typeof storageKey !== "string" ||
      !storageKey.startsWith(
        `${tenantId}/invoices/${invoiceId}/`,
      ) ||
      !storageKey.endsWith(".pdf")
    ) {
      return Response.json(
        { error: "Invalid invoice PDF storage key." },
        { status: 400 },
      );
    }

    const result = await withSystemTenant(
      tenantId,
      async (tx) => {
        const invoice = await tx.invoice.findFirst({
          where: {
            id: invoiceId,
            tenantId,
          },
          select: {
            id: true,
            status: true,
          },
        });

        if (!invoice) {
          return "NOT_FOUND" as const;
        }

        if (invoice.status === "VOID") {
          return "UNAVAILABLE" as const;
        }

        const expectedStorageKey =
          `${tenantId}/invoices/${invoiceId}/invoice.pdf`;

        if (storageKey !== expectedStorageKey) {
          return "INVALID_STORAGE_KEY" as const;
        }

        await tx.invoice.update({
          where: {
            id: invoice.id,
          },
          data: {
            pdfStatus: "GENERATED",
            pdfStorageKey: storageKey,
            pdfGeneratedAt: new Date(),
          },
        });

        return "SUCCESS" as const;
      },
    );

    if (result === "NOT_FOUND") {
      return Response.json(
        { error: "Invoice not found." },
        { status: 404 },
      );
    }

    if (result === "UNAVAILABLE") {
      return Response.json(
        { error: "This invoice cannot have a PDF generated." },
        { status: 409 },
      );
    }

    if (result === "INVALID_STORAGE_KEY") {
      return Response.json(
        { error: "Invalid invoice PDF storage key." },
        { status: 400 },
      );
    }

    return Response.json({
      message: "Invoice PDF generation completed successfully.",
      invoiceId,
      pdfStatus: "GENERATED",
    });
  } catch (error) {
    console.error(
      "Invoice PDF completion request failed:",
      error,
    );

    return Response.json(
      { error: "Unable to update invoice PDF status." },
      { status: 500 },
    );
  }
}