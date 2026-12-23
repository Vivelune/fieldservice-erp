import "server-only";

import {
  paymentWebhookSchema,
  type PaymentWebhookInput,
} from "@/lib/validations/payment-webhook";

export class InvalidPaymentWebhookError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidPaymentWebhookError";
  }
}

/**
 * Validates normalized payment webhook data.
 *
 * The caller must verify the provider's webhook authenticity
 * before passing data into this function.
 */
export function parsePaymentWebhook(
  payload: unknown,
): PaymentWebhookInput {
  const result = paymentWebhookSchema.safeParse(payload);

  if (!result.success) {
    throw new InvalidPaymentWebhookError(
      result.error.issues
        .map((issue) => {
          const field = issue.path.join(".");
          return `${field || "payload"}: ${issue.message}`;
        })
        .join("; "),
    );
  }

  return result.data;
}