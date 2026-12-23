import "server-only";

import type {
  InvoiceStatus,
  PaymentStatus,
} from "@/generated/prisma/client";

export type InvoicePaymentRecord = {
  amountCents: bigint;
  status: PaymentStatus;
};

export type InvoiceBalanceInput = {
  totalCents: bigint;
  payments: InvoicePaymentRecord[];
};

export type InvoiceBalanceResult = {
  totalCents: bigint;
  amountPaidCents: bigint;
  balanceCents: bigint;
  refundedCents: bigint;
  pendingCents: bigint;
  failedCents: bigint;
  status: InvoiceStatus;
  isFullyPaid: boolean;
  hasPartialPayment: boolean;
};

/**
 * Calculates the financial balance of an invoice.
 *
 * Only successful payments reduce the outstanding balance.
 *
 * Pending, failed and refunded payments are tracked
 * separately and do not reduce the invoice balance.
 */
export function calculateInvoiceBalance(
  input: InvoiceBalanceInput,
): InvoiceBalanceResult {
  if (input.totalCents < BigInt(0)) {
    throw new Error("Invoice total cannot be negative.");
  }

  let amountPaidCents = BigInt(0);
  let refundedCents = BigInt(0);
  let pendingCents = BigInt(0);
  let failedCents = BigInt(0);

  for (const payment of input.payments) {
    if (payment.amountCents <= BigInt(0)) {
      throw new Error(
        "Payment amounts must be greater than zero.",
      );
    }

    switch (payment.status) {
      case "SUCCEEDED":
        amountPaidCents += payment.amountCents;
        break;

      case "REFUNDED":
        refundedCents += payment.amountCents;
        break;

      case "PENDING":
        pendingCents += payment.amountCents;
        break;

      case "FAILED":
        failedCents += payment.amountCents;
        break;
    }
  }

  if (amountPaidCents > input.totalCents) {
    throw new Error(
      "Successful payments exceed the invoice total.",
    );
  }

  const balanceCents =
    input.totalCents - amountPaidCents;

  const isFullyPaid = balanceCents === BigInt(0);

  const hasPartialPayment =
    amountPaidCents > BigInt(0) && balanceCents > BigInt(0);

  let status: InvoiceStatus;

  if (isFullyPaid) {
    status = "PAID";
  } else if (hasPartialPayment) {
    status = "PARTIALLY_PAID";
  } else {
    status = "SENT";
  }

  return {
    totalCents: input.totalCents,
    amountPaidCents,
    balanceCents,
    refundedCents,
    pendingCents,
    failedCents,
    status,
    isFullyPaid,
    hasPartialPayment,
  };
}