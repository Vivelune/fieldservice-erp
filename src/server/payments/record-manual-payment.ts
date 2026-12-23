import "server-only";

import type { Prisma } from "@/generated/prisma/client";

export type ManualPaymentProvider =
  | "CASH"
  | "BANK_TRANSFER"
  | "OTHER";

export interface RecordManualPaymentInput {
  tenantId: string;
  invoiceId: string;
  amountCents: number;
  currency: string;
  provider: ManualPaymentProvider;
  providerReference?: string | null;
}

export class ManualPaymentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ManualPaymentError";
  }
}

/**
 * Records a payment received outside the online payment gateway.
 *
 * Manual payments are marked SUCCEEDED because the user recording
 * them is confirming that the money has already been received.
 *
 * The caller must execute this inside a tenant-scoped transaction.
 */
export async function recordManualPayment(
  tx: Prisma.TransactionClient,
  input: RecordManualPaymentInput,
) {
  if (
    !Number.isSafeInteger(input.amountCents) ||
    input.amountCents <= 0
  ) {
    throw new ManualPaymentError(
      "Payment amount must be a positive whole number of cents.",
    );
  }

  const currency = input.currency.trim().toUpperCase();

  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new ManualPaymentError("Invalid payment currency.");
  }

  const providerReference =
    input.providerReference?.trim() || null;

  if (providerReference && providerReference.length > 255) {
    throw new ManualPaymentError(
      "Payment reference cannot exceed 255 characters.",
    );
  }

  const invoice = await tx.invoice.findFirst({
    where: {
      id: input.invoiceId,
      tenantId: input.tenantId,
    },
    include: {
      payments: {
        where: {
          status: "SUCCEEDED",
        },
        select: {
          amountCents: true,
        },
      },
    },
  });

  if (!invoice) {
    throw new ManualPaymentError("Invoice not found.");
  }

  if (invoice.status === "DRAFT") {
    throw new ManualPaymentError(
      "Payments cannot be recorded against a draft invoice.",
    );
  }

  if (invoice.status === "VOID") {
    throw new ManualPaymentError(
      "Payments cannot be recorded against a void invoice.",
    );
  }

  if (invoice.status === "PAID") {
    throw new ManualPaymentError(
      "This invoice has already been paid.",
    );
  }

  if (invoice.currency.toUpperCase() !== currency) {
    throw new ManualPaymentError(
      "Payment currency must match the invoice currency.",
    );
  }

  const totalPaidCents = invoice.payments.reduce(
    (total, payment) => total + payment.amountCents,
    BigInt(0),
  );

  const outstandingCents =
    invoice.totalCents - totalPaidCents;

  if (outstandingCents <= BigInt(0)) {
    throw new ManualPaymentError(
      "There is no outstanding balance on this invoice.",
    );
  }

  const paymentAmountCents = BigInt(input.amountCents);

  if (paymentAmountCents > outstandingCents) {
    throw new ManualPaymentError(
      "Payment amount cannot exceed the outstanding invoice balance.",
    );
  }

  const newTotalPaidCents =
    totalPaidCents + paymentAmountCents;

  const invoiceIsFullyPaid =
    newTotalPaidCents >= invoice.totalCents;

  const now = new Date();

  const payment = await tx.payment.create({
    data: {
      tenantId: input.tenantId,
      invoiceId: invoice.id,
      amountCents: paymentAmountCents,
      currency,
      provider: input.provider,
      providerReference,
      status: "SUCCEEDED",
      paidAt: now,
    },
  });

  const updatedInvoice = await tx.invoice.update({
    where: {
      id: invoice.id,
    },
    data: {
      status: invoiceIsFullyPaid
        ? "PAID"
        : "PARTIALLY_PAID",
      paidAt: invoiceIsFullyPaid ? now : null,
    },
    select: {
      id: true,
      invoiceNumber: true,
      status: true,
      totalCents: true,
      paidAt: true,
    },
  });

  return {
    payment,
    invoice: updatedInvoice,
    totalPaidCents: newTotalPaidCents,
    outstandingCents:
      invoice.totalCents - newTotalPaidCents,
  };
}