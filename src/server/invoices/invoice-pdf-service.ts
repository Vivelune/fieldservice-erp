import "server-only";

import { requirePermission } from "@/lib/auth/permissions";
import { withAuthenticatedTenant } from "@/lib/auth/with-authenticated-tenant";

export class InvoicePdfNotFoundError extends Error {
  constructor(message = "Invoice not found.") {
    super(message);
    this.name = "InvoicePdfNotFoundError";
  }
}

export class InvoicePdfGenerationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvoicePdfGenerationError";
  }
}

export async function getInvoicePdfData(invoiceId: string) {
  if (
    typeof invoiceId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      invoiceId,
    )
  ) {
    throw new InvoicePdfGenerationError("Invalid invoice ID.");
  }

  return withAuthenticatedTenant(async (tx, context) => {
    requirePermission(
      context.role,
      "CREATE_INVOICE",
      "You do not have permission to generate invoice PDFs.",
    );

    const invoice = await tx.invoice.findFirst({
      where: {
        id: invoiceId,
        tenantId: context.tenantId,
      },
      include: {
        customer: true,
        job: true,
        lineItems: {
          orderBy: {
            createdAt: "asc",
          },
        },
        payments: {
          where: {
            status: "SUCCEEDED",
          },
          orderBy: {
            paidAt: "desc",
          },
          select: {
            amountCents: true,
            currency: true,
            provider: true,
            providerReference: true,
            paidAt: true,
          },
        },
        tenant: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
      },
    });

    if (!invoice) {
      throw new InvoicePdfNotFoundError();
    }

    const amountPaidCents = invoice.payments.reduce(
      (total, payment) => total + payment.amountCents,
      BigInt(0),
    );

    const balanceCents =
      invoice.totalCents - amountPaidCents;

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
        slug: invoice.tenant.slug,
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
        completedAt:
          invoice.job.completedAt?.toISOString() ?? null,
      },

      lineItems: invoice.lineItems.map((item) => ({
        id: item.id,
        type: item.type,
        description: item.description,
        quantity: item.quantity,
        unitPriceCents:
          item.unitPriceCents?.toString() ?? null,
        laborMinutes: item.laborMinutes,
        hourlyRateCents:
          item.hourlyRateCents?.toString() ?? null,
      })),

      payments: invoice.payments.map((payment) => ({
        amountCents: payment.amountCents.toString(),
        currency: payment.currency,
        provider: payment.provider,
        providerReference: payment.providerReference,
        paidAt: payment.paidAt?.toISOString() ?? null,
      })),

      summary: {
        amountPaidCents: amountPaidCents.toString(),
        balanceCents: balanceCents.toString(),
      },
    };
  });
}