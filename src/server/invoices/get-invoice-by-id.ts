import "server-only";

import type { Prisma } from "@/generated/prisma/client";

export async function getInvoiceById(
  tx: Prisma.TransactionClient,
  input: {
    tenantId: string;
    invoiceId: string;
  },
) {
  if (!input.tenantId || !input.invoiceId) {
    throw new Error("Tenant ID and invoice ID are required.");
  }

  const invoice = await tx.invoice.findFirst({
    where: {
      id: input.invoiceId,
      tenantId: input.tenantId,
    },

    include: {
      customer: true,

      job: {
        select: {
          id: true,
          title: true,
          description: true,
          completionNotes: true,
          status: true,
          completedAt: true,
        },
      },

      lineItems: {
        orderBy: {
          createdAt: "asc",
        },
      },

      payments: {
        orderBy: {
          createdAt: "desc",
        },
        select: {
          id: true,
          amountCents: true,
          currency: true,
          status: true,
          provider: true,
          providerReference: true,
          paidAt: true,
          createdAt: true,
        },
      },
    },
  });

  if (!invoice) {
    return null;
  }

  return {
    ...invoice,

    subtotalCents: invoice.subtotalCents.toString(),
    taxCents: invoice.taxCents.toString(),
    totalCents: invoice.totalCents.toString(),

    lineItems: invoice.lineItems.map((line) => ({
      ...line,
      unitPriceCents:
        line.unitPriceCents?.toString() ?? null,
      hourlyRateCents:
        line.hourlyRateCents?.toString() ?? null,
    })),

    payments: invoice.payments.map((payment) => ({
      ...payment,
      amountCents: payment.amountCents.toString(),
    })),
  };
}