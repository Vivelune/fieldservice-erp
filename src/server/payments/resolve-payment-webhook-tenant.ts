import "server-only";

import type { Prisma } from "@/generated/prisma/client";

export class PaymentWebhookTenantError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaymentWebhookTenantError";
  }
}

/**
 * Finds the payment associated with a webhook and assigns
 * the payment's tenant to the webhook event.
 *
 * This must run in a trusted system-level transaction because
 * the webhook may not have a tenant ID when it first arrives.
 */
export async function resolvePaymentWebhookTenant(
  tx: Prisma.TransactionClient,
  input: {
    eventId: string;
    provider: "PAWAPAY" | "STRIPE";
    providerReference: string;
  },
) {
  const providerReference = input.providerReference.trim();

  if (!providerReference) {
    throw new PaymentWebhookTenantError(
      "Payment provider reference is required.",
    );
  }

  const event = await tx.paymentWebhookEvent.findFirst({
    where: {
      id: input.eventId,
      provider: input.provider,
    },
  });

  if (!event) {
    throw new PaymentWebhookTenantError(
      "Payment webhook event was not found.",
    );
  }

  const payment = await tx.payment.findFirst({
    where: {
      provider: input.provider,
      providerReference,
    },
    select: {
      id: true,
      tenantId: true,
      invoiceId: true,
      amountCents: true,
      currency: true,
      status: true,
      provider: true,
      providerReference: true,
    },
  });

  if (!payment) {
    throw new PaymentWebhookTenantError(
      "No payment matches this provider reference.",
    );
  }

  if (
    event.tenantId &&
    event.tenantId !== payment.tenantId
  ) {
    throw new PaymentWebhookTenantError(
      "Webhook tenant does not match the payment tenant.",
    );
  }

  const updatedEvent =
    await tx.paymentWebhookEvent.update({
      where: {
        id: event.id,
      },
      data: {
        tenantId: payment.tenantId,
      },
    });

  return {
    event: updatedEvent,
    payment,
  };
}