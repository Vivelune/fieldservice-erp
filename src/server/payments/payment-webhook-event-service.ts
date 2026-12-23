import "server-only";

import type { Prisma } from "@/generated/prisma/client";

export type WebhookPaymentProvider =
  | "PAWAPAY"
  | "STRIPE";

export interface RegisterPaymentWebhookInput {
  provider: WebhookPaymentProvider;
  providerEventId: string;
  eventType: string;
  payload: Prisma.InputJsonValue;
  tenantId?: string | null;
}

/**
 * Registers a payment webhook event.
 *
 * The provider + providerEventId compound unique constraint
 * makes webhook registration idempotent.
 *
 * If the provider sends the same event again, the existing
 * event is returned instead of creating another record.
 */
export async function registerPaymentWebhookEvent(
  tx: Prisma.TransactionClient,
  input: RegisterPaymentWebhookInput,
) {
  const providerEventId = input.providerEventId.trim();
  const eventType = input.eventType.trim();

  if (!providerEventId) {
    throw new Error("Provider event ID is required.");
  }

  if (providerEventId.length > 255) {
    throw new Error("Provider event ID is too long.");
  }

  if (!eventType) {
    throw new Error("Webhook event type is required.");
  }

  if (eventType.length > 255) {
    throw new Error("Webhook event type is too long.");
  }

  const event = await tx.paymentWebhookEvent.upsert({
    where: {
      provider_providerEventId: {
        provider: input.provider,
        providerEventId,
      },
    },
    create: {
      provider: input.provider,
      providerEventId,
      eventType,
      payload: input.payload,
      tenantId: input.tenantId ?? null,
      status: "PENDING",
      attempts: 0,
    },
    update: {},
  });

  return {
    event,
    alreadyRegistered:
      event.providerEventId === providerEventId &&
      event.status !== "PENDING",
  };
}