import { z } from "zod";

/**
 * Manual payment creation validation.
 *
 * PAWAPAY payments are handled separately through
 * the payment-provider integration.
 */
export const createManualPaymentSchema = z.object({
  invoiceId: z.string().uuid("Invalid invoice ID."),

  amountCents: z
    .number()
    .int("Payment amount must be a whole number of cents.")
    .positive("Payment amount must be greater than zero.")
    .max(
      Number.MAX_SAFE_INTEGER,
      "Payment amount is too large.",
    ),

  currency: z
    .string()
    .trim()
    .toUpperCase()
    .length(3, "Currency must contain exactly three letters.")
    .regex(/^[A-Z]{3}$/, "Invalid currency code.")
    .default("USD"),

  provider: z.enum([
    "CASH",
    "BANK_TRANSFER",
    "OTHER",
  ]),

  providerReference: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .optional()
    .nullable(),
});

export type CreateManualPaymentInput = z.infer<
  typeof createManualPaymentSchema
>;

export const recordPaymentSchema = createManualPaymentSchema;

export type RecordPaymentInput = CreateManualPaymentInput;