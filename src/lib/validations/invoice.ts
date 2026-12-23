import { z } from "zod";

const MAX_SAFE_CENTS = Number.MAX_SAFE_INTEGER;

export const invoiceMaterialSchema = z.object({
  description: z
    .string()
    .trim()
    .min(1, "Material description is required.")
    .max(255, "Material description is too long."),

  quantity: z
    .number()
    .int("Quantity must be a whole number.")
    .min(1, "Quantity must be at least 1.")
    .max(100000, "Quantity is too large."),

  unitPriceCents: z
    .number()
    .int("Unit price must be an integer number of cents.")
    .min(0, "Unit price cannot be negative.")
    .max(MAX_SAFE_CENTS, "Unit price is too large."),
});

export const createDraftInvoiceSchema = z.object({
  jobId: z.string().uuid("Invalid job ID."),

  laborDescription: z
    .string()
    .trim()
    .min(1, "Labor description is required.")
    .max(255, "Labor description is too long.")
    .default("Labor"),

  laborMinutes: z
    .number()
    .int("Labor duration must be expressed in whole minutes.")
    .min(1, "Labor duration must be at least one minute.")
    .max(525600, "Labor duration cannot exceed one year."),

  hourlyRateCents: z
    .number()
    .int("Hourly rate must be an integer number of cents.")
    .min(0, "Hourly rate cannot be negative.")
    .max(MAX_SAFE_CENTS, "Hourly rate is too large."),

  materials: z
    .array(invoiceMaterialSchema)
    .max(100, "An invoice cannot contain more than 100 material lines.")
    .default([]),

  taxRateBps: z
    .number()
    .int("Tax rate must be an integer number of basis points.")
    .min(0, "Tax rate cannot be negative.")
    .max(10000, "Tax rate cannot exceed 100%.")
    .default(0),
});

export type CreateDraftInvoiceInput = z.infer<
  typeof createDraftInvoiceSchema
>;

export type InvoiceMaterialInput = z.infer<
  typeof invoiceMaterialSchema
>;