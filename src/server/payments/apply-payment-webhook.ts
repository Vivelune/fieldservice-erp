import "server-only";

import type { Prisma } from "@/generated/prisma/client";

import { findPaymentByProviderReference } from "./find-payment-by-provider-reference";
import { updatePaymentStatus } from "./payment-status-service";

import type { PaymentWebhookInput } from "@/lib/validations/payment-webhook";

export class ApplyPaymentWebhookError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApplyPaymentWebhookError";
  }
}

/**
 * Applies a previously authenticated and normalized payment webhook.
 *
 * The caller must:
 * 1. Verify the provider's webhook signature.
 * 2. Register and claim the webhook event.
 * 3. Run this function in a transaction scoped to the payment tenant.
 */
export async function applyPaymentWebhook(
  tx: Prisma.TransactionClient,
  input: {
    tenantId: string;
    eventId: string;
    webhook: PaymentWebhookInput;
  },
) {
  const event = await tx.paymentWebhookEvent.findFirst({
    where: {
      id: input.eventId,
      tenantId: input.tenantId,
      provider: input.webhook.provider,
      status: "PROCESSING",
      providerEventId: input.webhook.providerEventId,
    },
  });

  if (!event) {
    throw new ApplyPaymentWebhookError(
      "The webhook event is not available for processing.",
    );
  }

  const payment = await findPaymentByProviderReference(tx, {
    provider: input.webhook.provider,
    providerReference: input.webhook.providerReference,
  });

  if (!payment || payment.invoice.tenantId !== input.tenantId) {
    throw new ApplyPaymentWebhookError(
      "The payment could not be found for this tenant.",
    );
  }

  if (
    input.webhook.amountCents !== undefined &&
    BigInt(input.webhook.amountCents) !== payment.amountCents
  ) {
    throw new ApplyPaymentWebhookError(
      "Webhook amount does not match the recorded payment.",
    );
  }

  if (
    input.webhook.currency !== undefined &&
    input.webhook.currency !== payment.currency.toUpperCase()
  ) {
    throw new ApplyPaymentWebhookError(
      "Webhook currency does not match the recorded payment.",
    );
  }

  const updatedPayment = await updatePaymentStatus(tx, {
    tenantId: input.tenantId,
    paymentId: payment.id,
    status: input.webhook.paymentStatus,
  });

  return {
    payment: updatedPayment,
    eventId: event.id,
  };
}