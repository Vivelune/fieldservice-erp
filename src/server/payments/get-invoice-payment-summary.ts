import "server-only";

import type { Prisma } from "@/generated/prisma/client";

export class InvoicePaymentSummaryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvoicePaymentSummaryError";
  }
}

/**
 * Retrieves an invoice's payment summary.
 *
 * The caller must execute this inside a tenant-scoped transaction.
 */
export async function getInvoicePaymentSummary(
  tx: Prisma.TransactionClient,
  input: {
    tenantId: string;
    invoiceId: string;
  },
) {
  const invoice = await tx.invoice.findFirst({
    where: {
      id: input.invoiceId,
      tenantId: input.tenantId,
    },
    select: {
      id: true,
      invoiceNumber: true,
      status: true,
      currency: true,
      totalCents: true,
      payments: {
        orderBy: {
          createdAt: "desc",
        },
        select: {
          id: true,
          amountCents: true,
          currency: true,
          provider: true,
          providerReference: true,
          status: true,
          paidAt: true,
          createdAt: true,
        },
      },
    },
  });

  if (!invoice) {
    throw new InvoicePaymentSummaryError("Invoice not found.");
  }

  const successfulPayments = invoice.payments.filter(
    (payment) => payment.status === "SUCCEEDED",
  );

  const totalPaidCents = successfulPayments.reduce(
    (total, payment) => total + payment.amountCents,
    BigInt(0),
  );

  const outstandingCents =
    invoice.totalCents > totalPaidCents
      ? invoice.totalCents - totalPaidCents
      : BigInt(0);

  const totalRefundedCents = invoice.payments
    .filter((payment) => payment.status === "REFUNDED")
    .reduce(
      (total, payment) => total + payment.amountCents,
      BigInt(0),
    );

  return {
    invoice: {
      id: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      status: invoice.status,
      currency: invoice.currency,
      totalCents: invoice.totalCents.toString(),
    },

    payments: invoice.payments.map((payment) => ({
      id: payment.id,
      amountCents: payment.amountCents.toString(),
      currency: payment.currency,
      provider: payment.provider,
      providerReference: payment.providerReference,
      status: payment.status,
      paidAt: payment.paidAt?.toISOString() ?? null,
      createdAt: payment.createdAt.toISOString(),
    })),

    summary: {
      totalPaidCents: totalPaidCents.toString(),
      outstandingCents: outstandingCents.toString(),
      totalRefundedCents: totalRefundedCents.toString(),
      isPaid: outstandingCents === BigInt(0),
      paymentCount: invoice.payments.length,
    },
  };
}