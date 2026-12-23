import "server-only";

import type { Prisma } from "@/generated/prisma/client";

export class PaymentWebhookProcessingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaymentWebhookProcessingError";
  }
}

/**
 * Claims a webhook event for processing.
 *
 * Only PENDING or FAILED events can be claimed.
 * The conditional update prevents two workers from claiming
 * the same event simultaneously.
 */
export async function claimPaymentWebhookEvent(
  tx: Prisma.TransactionClient,
  eventId: string,
) {
  const claim = await tx.paymentWebhookEvent.updateMany({
    where: {
      id: eventId,
      status: {
        in: ["PENDING", "FAILED"],
      },
    },
    data: {
      status: "PROCESSING",
      attempts: {
        increment: 1,
      },
      lastError: null,
    },
  });

  if (claim.count !== 1) {
    return null;
  }

  return tx.paymentWebhookEvent.findUnique({
    where: {
      id: eventId,
    },
  });
}

/**
 * Marks a webhook event as successfully processed.
 */
export async function markPaymentWebhookProcessed(
  tx: Prisma.TransactionClient,
  eventId: string,
) {
  const result = await tx.paymentWebhookEvent.updateMany({
    where: {
      id: eventId,
      status: "PROCESSING",
    },
    data: {
      status: "PROCESSED",
      processedAt: new Date(),
      lastError: null,
    },
  });

  if (result.count !== 1) {
    throw new PaymentWebhookProcessingError(
      "Webhook event could not be marked as processed.",
    );
  }

  return tx.paymentWebhookEvent.findUnique({
    where: {
      id: eventId,
    },
  });
}

/**
 * Marks a webhook event as failed.
 *
 * Failed events can be claimed again for retry.
 */
export async function markPaymentWebhookFailed(
  tx: Prisma.TransactionClient,
  eventId: string,
  error: unknown,
) {
  const message =
    error instanceof Error
      ? error.message
      : "Unknown webhook processing error.";

  const result = await tx.paymentWebhookEvent.updateMany({
    where: {
      id: eventId,
      status: "PROCESSING",
    },
    data: {
      status: "FAILED",
      lastError: message.slice(0, 2000),
    },
  });

  if (result.count !== 1) {
    throw new PaymentWebhookProcessingError(
      "Webhook event could not be marked as failed.",
    );
  }

  return tx.paymentWebhookEvent.findUnique({
    where: {
      id: eventId,
    },
  });
}