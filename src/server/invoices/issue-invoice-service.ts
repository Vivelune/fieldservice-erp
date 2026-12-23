import "server-only";

import { requirePermission } from "@/lib/auth/permissions";
import { withAuthenticatedTenant } from "@/lib/auth/with-authenticated-tenant";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class IssueInvoiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IssueInvoiceError";
  }
}

export async function issueInvoice(invoiceId: string) {
  if (!UUID_REGEX.test(invoiceId)) {
    throw new IssueInvoiceError("Invalid invoice ID.");
  }

  return withAuthenticatedTenant(async (tx, context) => {
    requirePermission(
      context.role,
      "CREATE_INVOICE",
      "You do not have permission to issue invoices.",
    );

    const lockedInvoices = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM invoices
      WHERE tenant_id = ${context.tenantId}::uuid
        AND id = ${invoiceId}::uuid
      FOR UPDATE
    `;

    if (lockedInvoices.length !== 1) {
      throw new IssueInvoiceError("Invoice not found.");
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
        issuedAt: true,
      },
    });

    if (!invoice) {
      throw new IssueInvoiceError("Invoice not found.");
    }

    if (invoice.status === "VOID") {
      throw new IssueInvoiceError("A void invoice cannot be issued.");
    }

    if (invoice.status !== "DRAFT") {
      return {
        issued: false,
        invoiceId: invoice.id,
        status: invoice.status,
      };
    }

    const issuedAt = new Date();

    const updated = await tx.invoice.updateMany({
      where: {
        id: invoice.id,
        tenantId: context.tenantId,
        status: "DRAFT",
      },
      data: {
        status: "SENT",
        issuedAt,
      },
    });

    if (updated.count !== 1) {
      throw new IssueInvoiceError(
        "The invoice changed while it was being issued.",
      );
    }

    await tx.outboxEvent.create({
      data: {
        tenantId: context.tenantId,
        eventType: "invoice.issued",
        payload: {
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          issuedBy: context.userId,
        },
      },
    });

    return {
      issued: true,
      invoiceId: invoice.id,
      status: "SENT" as const,
    };
  });
}
