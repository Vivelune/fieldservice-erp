import "server-only";

import { requirePermission } from "@/lib/auth/permissions";
import { withAuthenticatedTenant } from "@/lib/auth/with-authenticated-tenant";
import { createInvoicePdfDownloadUrl as signInvoicePdf } from "@/server/invoices/invoice-pdf-storage";

import { InvoicePdfNotFoundError } from "./invoice-pdf-service";

export class InvoicePdfDownloadNotReadyError extends Error {
  constructor() {
    super("The invoice PDF is not ready to download.");
    this.name = "InvoicePdfDownloadNotReadyError";
  }
}

export async function createInvoicePdfDownloadUrl(invoiceId: string) {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      invoiceId,
    )
  ) {
    throw new InvoicePdfNotFoundError("Invalid invoice ID.");
  }

  return withAuthenticatedTenant(async (tx, context) => {
    requirePermission(
      context.role,
      "CREATE_INVOICE",
      "You do not have permission to download invoice PDFs.",
    );

    const invoice = await tx.invoice.findFirst({
      where: {
        id: invoiceId,
        tenantId: context.tenantId,
      },
      select: {
        id: true,
        invoiceNumber: true,
        pdfStatus: true,
        pdfStorageKey: true,
      },
    });

    if (!invoice) {
      throw new InvoicePdfNotFoundError();
    }

    if (invoice.pdfStatus !== "GENERATED" || !invoice.pdfStorageKey) {
      throw new InvoicePdfDownloadNotReadyError();
    }

    return signInvoicePdf({
      tenantId: context.tenantId,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      storageKey: invoice.pdfStorageKey,
    });
  });
}
