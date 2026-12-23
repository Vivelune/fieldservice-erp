import { z } from "zod";

export const pawapayCheckoutRequestSchema = z.object({
  checkoutId: z.string().uuid(),
  returnUrl: z.string().url(),
  returnMethod: z.enum(["INSTANT", "COUNTDOWN", "CUSTOMER_ACTION"]),
  defaultLanguage: z.enum(["en", "fr"]),
  countries: z.array(z.string().regex(/^[A-Z]{3}$/)).min(1),
  expiresAfter: z.number().int().min(3).max(60),
  amounts: z.array(
    z.object({
      country: z.string().regex(/^[A-Z]{3}$/),
      currency: z.string().regex(/^[A-Z]{3}$/),
      amount: z.string().regex(/^\d+(?:\.\d{1,2})?$/),
    }),
  ).min(1),
  clientReferenceId: z.string().min(1).max(100),
  reason: z.object({
    en: z.string().min(4).max(22),
  }),
  metadata: z.array(z.record(z.string(), z.union([
    z.string(),
    z.boolean(),
  ]))).optional(),
});

export const pawapayCheckoutResponseSchema = z.object({
  checkoutId: z.string().uuid(),
  status: z.enum([
    "ACCEPTED",
    "REJECTED",
    "DUPLICATE_IGNORED",
  ]),
  redirectUrl: z.string().url().optional(),
  checkoutCode: z.string().optional(),
  failureReason: z.object({
    failureCode: z.string(),
    failureMessage: z.string(),
  }).optional(),
});

export const pawapayCheckoutStatusSchema = z.object({
  status: z.enum(["FOUND", "NOT_FOUND"]),
  data: z.object({
    checkoutId: z.string().uuid(),
    status: z.string(),
    redirectUrl: z.string().url().optional(),
    checkoutCode: z.string().optional(),
  }).optional(),
});

export const pawapayCheckoutCallbackSchema = z.object({
  checkoutId: z.string().uuid(),
  status: z.enum([
    "COMPLETED",
    "FAILED",
    "EXPIRED",
    "CANCELLED",
  ]),
  clientReferenceId: z.string().min(1).max(100),
  providerTransactionId: z.string().min(1).max(255).optional(),
  depositStatus: z.enum([
    "COMPLETED",
    "FAILED",
    "ENQUEUED",
  ]).optional(),
  deposit: z.object({
    status: z.enum([
      "COMPLETED",
      "FAILED",
      "ENQUEUED",
    ]),
    amount: z.string().regex(/^\d+(?:\.\d{1,2})?$/),
    currency: z.string().regex(/^[A-Z]{3}$/),
    providerTransactionId: z.string().min(1).max(255).optional(),
    failureReason: z.object({
      failureCode: z.string(),
      failureMessage: z.string(),
    }).optional(),
  }).optional(),
});
