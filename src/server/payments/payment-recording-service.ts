import "server-only";

import { randomUUID } from "node:crypto";

import {
  type InvoiceStatus,
  Prisma,
} from "@/generated/prisma/client";

import { requirePermission } from "@/lib/auth/permissions";
import { withAuthenticatedTenant } from "@/lib/auth/with-authenticated-tenant";

import {
  recordPaymentSchema,
  type RecordPaymentInput,
} from "@/lib/validations/payment";

const MAX_BIGINT = BigInt("9223372036854775807");

function isUniqueConstraintError(error: unknown): boolean {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError
  ) {
    return error.code === "P2002";
  }

  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}

export class PaymentValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaymentValidationError";
  }
}

export class InvoiceNotPayableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvoiceNotPayableError";
  }
}

export class PaymentConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaymentConflictError";
  }
}

function calculatePaidAmount(
  payments: Array<{
    amountCents: bigint;
    status: string;
  }>,
): bigint {
  return payments.reduce((total, payment) => {
    if (payment.status === "SUCCEEDED") {
      return total + payment.amountCents;
    }

    return total;
  }, BigInt(0));
}

function calculateInvoiceStatus(
  totalCents: bigint,
  paidCents: bigint,
  currentStatus: InvoiceStatus,
): InvoiceStatus {
  if (currentStatus === "VOID") {
    return "VOID";
  }

  if (paidCents >= totalCents) {
    return "PAID";
  }

  if (paidCents > BigInt(0)) {
    return "PARTIALLY_PAID";
  }

  return currentStatus;
}

export async function recordPayment(input: RecordPaymentInput) {
  const validation = recordPaymentSchema.safeParse(input);

  if (!validation.success) {
    throw new PaymentValidationError(
      validation.error.issues[0]?.message ??
        "Invalid payment information.",
    );
  }

  const data = validation.data;

  const amountCents = BigInt(data.amountCents);

  if (amountCents > MAX_BIGINT) {
    throw new PaymentValidationError(
      "Payment amount is too large.",
    );
  }

  return withAuthenticatedTenant(async (tx, context) => {
    requirePermission(
      context.role,
      "RECORD_PAYMENT",
      "You do not have permission to record payments.",
    );

    const lockedInvoices = await tx.$queryRaw<
      Array<{ id: string }>
    >`
      SELECT id
      FROM invoices
      WHERE tenant_id = ${context.tenantId}::uuid
        AND id = ${data.invoiceId}::uuid
      FOR UPDATE
    `;

    if (lockedInvoices.length !== 1) {
      throw new InvoiceNotPayableError(
        "Invoice not found.",
      );
    }

    const invoice = await tx.invoice.findFirst({
      where: {
        id: data.invoiceId,
        tenantId: context.tenantId,
      },
      select: {
        id: true,
        invoiceNumber: true,
        totalCents: true,
        currency: true,
        status: true,
        payments: {
          select: {
            amountCents: true,
            status: true,
          },
        },
      },
    });

    if (!invoice) {
      throw new InvoiceNotPayableError(
        "Invoice not found.",
      );
    }

    if (invoice.status === "VOID") {
      throw new InvoiceNotPayableError(
        "Payments cannot be recorded against a void invoice.",
      );
    }

    if (invoice.status === "DRAFT") {
      throw new InvoiceNotPayableError(
        "A draft invoice must be issued before receiving payment.",
      );
    }

    if (
      data.currency.toUpperCase() !==
      invoice.currency.toUpperCase()
    ) {
      throw new PaymentConflictError(
        "Payment currency must match the invoice currency.",
      );
    }

    const successfulPayments = calculatePaidAmount(
      invoice.payments,
    );

    const outstandingBalance =
      invoice.totalCents - successfulPayments;

    if (outstandingBalance <= BigInt(0)) {
      throw new PaymentConflictError(
        "This invoice has already been fully paid.",
      );
    }

    if (amountCents > outstandingBalance) {
      throw new PaymentConflictError(
        "Payment exceeds the outstanding invoice balance.",
      );
    }

    let payment;

    try {
      payment = await tx.payment.create({
        data: {
          id: randomUUID(),
          tenantId: context.tenantId,
          invoiceId: invoice.id,
          amountCents,
          currency: invoice.currency,
          provider: data.provider,
          providerReference: data.providerReference ?? null,
          status: "SUCCEEDED",
          paidAt: new Date(),
        },
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new PaymentConflictError(
          "A payment with this provider reference already exists.",
        );
      }

      throw error;
    }

    const updatedPaidAmount =
      successfulPayments + amountCents;

    const newInvoiceStatus = calculateInvoiceStatus(
      invoice.totalCents,
      updatedPaidAmount,
      invoice.status,
    );

    const updatedInvoice = await tx.invoice.update({
      where: {
        id: invoice.id,
      },
      data: {
        status: newInvoiceStatus,
        paidAt:
          newInvoiceStatus === "PAID"
            ? new Date()
            : null,
      },
    });

    await tx.outboxEvent.create({
      data: {
        id: randomUUID(),
        tenantId: context.tenantId,
        eventType: "payment.recorded",
        payload: {
          paymentId: payment.id,
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          amountCents: amountCents.toString(),
          currency: invoice.currency,
          provider: data.provider,
          invoiceStatus: newInvoiceStatus,
        },
      },
    });

    return {
      payment,
      invoice: updatedInvoice,
      outstandingBalanceCents:
        invoice.totalCents - updatedPaidAmount,
    };
  });
}