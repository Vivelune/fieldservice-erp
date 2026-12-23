import "server-only";

import { requirePermission } from "@/lib/auth/permissions";
import { withAuthenticatedTenant } from "@/lib/auth/with-authenticated-tenant";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class InvoicePdfRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvoicePdfRequestError";
  }
}

export async function requestInvoicePdf(invoiceId: string) {
  if (!UUID_REGEX.test(invoiceId)) {
    throw new InvoicePdfRequestError("Invalid invoice ID.");
  }

  return withAuthenticatedTenant(async (tx, context) => {
    requirePermission(
      context.role,
      "CREATE_INVOICE",
      "You do not have permission to request invoice PDFs.",
    );

    const lockedInvoices = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM invoices
      WHERE tenant_id = ${context.tenantId}::uuid
        AND id = ${invoiceId}::uuid
      FOR UPDATE
    `;

    if (lockedInvoices.length !== 1) {
      throw new InvoicePdfRequestError("Invoice not found.");
    }

    const invoice = await tx.invoice.findFirst({
      where: {
        id: invoiceId,
        tenantId: context.tenantId,
      },
      select: {
        id: true,
        invoiceNumber: true,
        status: true,
        pdfStatus: true,
      },
    });

    if (!invoice) {
      throw new InvoicePdfRequestError("Invoice not found.");
    }

    if (invoice.status === "VOID") {
      throw new InvoicePdfRequestError(
        "A void invoice cannot have a PDF generated.",
      );
    }

    if (
      invoice.pdfStatus === "PENDING" ||
      invoice.pdfStatus === "GENERATING" ||
      invoice.pdfStatus === "GENERATED"
    ) {
      return {
        requested: false,
        invoiceId: invoice.id,
        pdfStatus: invoice.pdfStatus,
      };
    }

    await tx.invoice.update({
      where: {
        id: invoice.id,
      },
      data: {
        pdfStatus: "PENDING",
        pdfStorageKey: null,
        pdfGeneratedAt: null,
      },
    });

    await tx.outboxEvent.create({
      data: {
        tenantId: context.tenantId,
        eventType: "invoice.pdf.requested",
        payload: {
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          requestedBy: context.userId,
        },
      },
    });

    return {
      requested: true,
      invoiceId: invoice.id,
      pdfStatus: "PENDING" as const,
    };
  });
}
