import "server-only";

import { requirePermission } from "@/lib/auth/permissions";
import { withAuthenticatedTenant } from "@/lib/auth/with-authenticated-tenant";

export class InvoicePaymentHistoryNotFoundError extends Error {
  constructor(message = "Invoice not found.") {
    super(message);
    this.name = "InvoicePaymentHistoryNotFoundError";
  }
}

export async function getInvoicePaymentHistory(
  invoiceId: string,
) {
  if (
    typeof invoiceId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      invoiceId,
    )
  ) {
    throw new Error("Invalid invoice ID.");
  }

  return withAuthenticatedTenant(async (tx, context) => {
    requirePermission(
      context.role,
      "RECORD_PAYMENT",
      "You do not have permission to view payment history.",
    );

    const invoice = await tx.invoice.findFirst({
      where: {
        id: invoiceId,
        tenantId: context.tenantId,
      },
      select: {
        id: true,
        invoiceNumber: true,
        currency: true,
        totalCents: true,
        status: true,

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
            providerTransactionId: true,
            failureCode: true,
            failureMessage: true,
            paidAt: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    });

    if (!invoice) {
      throw new InvoicePaymentHistoryNotFoundError();
    }

    const successfulPayments = invoice.payments
      .filter((payment) => payment.status === "SUCCEEDED")
      .reduce(
        (total, payment) => total + payment.amountCents,
        BigInt(0),
      );

    const refundedPayments = invoice.payments
      .filter((payment) => payment.status === "REFUNDED")
      .reduce(
        (total, payment) => total + payment.amountCents,
        BigInt(0),
      );

    const outstandingBalance =
      invoice.totalCents > successfulPayments
        ? invoice.totalCents - successfulPayments
        : BigInt(0);

    return {
      invoice: {
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        currency: invoice.currency,
        totalCents: invoice.totalCents,
        status: invoice.status,
      },

      payments: invoice.payments,

      summary: {
        totalCents: invoice.totalCents,
        successfulPaymentsCents: successfulPayments,
        refundedPaymentsCents: refundedPayments,
        outstandingBalanceCents: outstandingBalance,
        paymentCount: invoice.payments.length,
      },
    };
  });
}