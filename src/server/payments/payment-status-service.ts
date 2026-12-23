import "server-only";

import type { Prisma } from "@/generated/prisma/client";

export type PaymentStatusUpdate = "SUCCEEDED" | "FAILED" | "REFUNDED";

export class PaymentStatusUpdateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaymentStatusUpdateError";
  }
}

/**
 * Updates a payment and recalculates its invoice status.
 *
 * IMPORTANT:
 * The caller must supply a Prisma transaction client obtained
 * through the authenticated tenant transaction helper.
 */
export async function updatePaymentStatus(
  tx: Prisma.TransactionClient,
  input: {
    tenantId: string;
    paymentId: string;
    status: PaymentStatusUpdate;
    providerTransactionId?: string | null;
    failureCode?: string | null;
    failureMessage?: string | null;
  },
) {
  const payment = await tx.payment.findFirst({
    where: {
      id: input.paymentId,
      tenantId: input.tenantId,
    },
    include: {
      invoice: true,
    },
  });

  if (!payment) {
    throw new PaymentStatusUpdateError("Payment was not found.");
  }

  if (payment.invoice.status === "VOID") {
    throw new PaymentStatusUpdateError(
      "Payments cannot be updated for a void invoice.",
    );
  }

  const currentStatus = payment.status;
  const nextStatus = input.status;

  const allowedTransitions: Record<string, string[]> = {
    PENDING: ["SUCCEEDED", "FAILED"],
    SUCCEEDED: ["REFUNDED"],
    FAILED: [],
    REFUNDED: [],
  };

  if (currentStatus !== nextStatus) {
    const allowed = allowedTransitions[currentStatus] ?? [];

    if (!allowed.includes(nextStatus)) {
      throw new PaymentStatusUpdateError(
        `Payment cannot transition from ${currentStatus} to ${nextStatus}.`,
      );
    }
  }

  const now = new Date();

  const updatedPayment = await tx.payment.update({
    where: {
      id: payment.id,
    },
    data: {
      status: nextStatus,
      paidAt: nextStatus === "SUCCEEDED" ? payment.paidAt ?? now : null,
      providerTransactionId:
        input.providerTransactionId ?? payment.providerTransactionId,
      failureCode:
        nextStatus === "FAILED" ? input.failureCode ?? null : null,
      failureMessage:
        nextStatus === "FAILED" ? input.failureMessage ?? null : null,
    },
  });

  const payments = await tx.payment.findMany({
    where: {
      tenantId: input.tenantId,
      invoiceId: payment.invoiceId,
    },
    select: {
      amountCents: true,
      status: true,
    },
  });

  const paidCents = payments.reduce((total, item) => {
    return item.status === "SUCCEEDED"
      ? total + item.amountCents
      : total;
  }, BigInt(0));

  const invoiceTotal = payment.invoice.totalCents;

  let invoiceStatus: "SENT" | "PARTIALLY_PAID" | "PAID";

  if (paidCents >= invoiceTotal) {
    invoiceStatus = "PAID";
  } else if (paidCents > BigInt(0)) {
    invoiceStatus = "PARTIALLY_PAID";
  } else {
    invoiceStatus = "SENT";
  }

  await tx.invoice.update({
    where: {
      id: payment.invoiceId,
    },
    data: {
      status: invoiceStatus,
      paidAt: invoiceStatus === "PAID" ? now : null,
    },
  });

  return {
    payment: updatedPayment,
    invoice: {
      id: payment.invoiceId,
      status: invoiceStatus,
      totalCents: invoiceTotal.toString(),
      paidCents: paidCents.toString(),
      balanceCents: (invoiceTotal - paidCents > BigInt(0)
        ? invoiceTotal - paidCents
        : BigInt(0)
      ).toString(),
    },
  };
}