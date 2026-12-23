import "server-only";

import { withSystemTenant } from "@/lib/tenancy/with-tenant";

import type { InvoicePdfData } from "./invoice-pdf-html";

export class InvoicePdfWorkerNotFoundError extends Error {
  constructor() {
    super("Invoice was not found.");
    this.name = "InvoicePdfWorkerNotFoundError";
  }
}

export class InvoicePdfWorkerUnavailableError extends Error {
  constructor() {
    super("This invoice is not available for PDF generation.");
    this.name = "InvoicePdfWorkerUnavailableError";
  }
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function getInvoicePdfDataForWorker(
  tenantId: string,
  invoiceId: string,
): Promise<InvoicePdfData> {
  if (!UUID_REGEX.test(tenantId) || !UUID_REGEX.test(invoiceId)) {
    throw new InvoicePdfWorkerNotFoundError();
  }

  return withSystemTenant(tenantId, async (tx) => {
    const invoice = await tx.invoice.findFirst({
      where: {
        id: invoiceId,
        tenantId,
      },
      include: {
        tenant: {
          select: {
            name: true,
          },
        },
        customer: true,
        job: true,
        lineItems: {
          orderBy: {
            createdAt: "asc",
          },
        },
      },
    });

    if (!invoice) {
      throw new InvoicePdfWorkerNotFoundError();
    }

    if (invoice.status === "VOID") {
      throw new InvoicePdfWorkerUnavailableError();
    }

    await tx.invoice.update({
      where: { id: invoice.id },
      data: { pdfStatus: "GENERATING" },
    });

    return {
      invoice: {
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        status: invoice.status,
        currency: invoice.currency,
        subtotalCents: invoice.subtotalCents.toString(),
        taxRateBps: invoice.taxRateBps,
        taxCents: invoice.taxCents.toString(),
        totalCents: invoice.totalCents.toString(),
        issuedAt: invoice.issuedAt?.toISOString() ?? null,
        dueAt: invoice.dueAt?.toISOString() ?? null,
        createdAt: invoice.createdAt.toISOString(),
      },

      company: {
        name: invoice.tenant.name,
      },

      customer: {
        name: invoice.customer.name,
        email: invoice.customer.email,
        phone: invoice.customer.phone,
        street: invoice.customer.street,
        city: invoice.customer.city,
        state: invoice.customer.state,
        zipCode: invoice.customer.zipCode,
        country: invoice.customer.country,
      },

      job: {
        id: invoice.job.id,
        title: invoice.job.title,
        description: invoice.job.description,
        completionNotes: invoice.job.completionNotes,
        completedAt: invoice.job.completedAt?.toISOString() ?? null,
      },

      lineItems: invoice.lineItems.map((item) => ({
        id: item.id,
        type: item.type,
        description: item.description,
        quantity: item.quantity,
        unitPriceCents: item.unitPriceCents?.toString() ?? null,
        laborMinutes: item.laborMinutes,
        hourlyRateCents: item.hourlyRateCents?.toString() ?? null,
      })),
    };
  });
}