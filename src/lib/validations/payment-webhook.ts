import { z } from "zod";

/**
 * Normalized webhook data used internally after the provider's
 * signature and authenticity have been verified.
 *
 * This is not a replacement for pawaPay or Stripe signature
 * verification.
 */
export const paymentWebhookSchema = z.object({
  provider: z.enum(["PAWAPAY", "STRIPE"]),

  providerEventId: z
    .string()
    .trim()
    .min(1)
    .max(255),

  eventType: z
    .string()
    .trim()
    .min(1)
    .max(255),

  providerReference: z
    .string()
    .trim()
    .min(1)
    .max(255),

  paymentStatus: z.enum([
    "SUCCEEDED",
    "FAILED",
    "REFUNDED",
  ]),

  amountCents: z
    .number()
    .int()
    .positive()
    .max(Number.MAX_SAFE_INTEGER)
    .optional(),

  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/)
    .optional(),
});

export type PaymentWebhookInput = z.infer<
  typeof paymentWebhookSchema
>;