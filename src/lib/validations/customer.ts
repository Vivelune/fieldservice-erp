
import { z } from "zod";

const optionalEmailSchema = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().trim().email("Enter a valid email address.").max(255).optional(),
);

const optionalPhoneSchema = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().trim().max(40, "Phone number is too long.").optional(),
);

export const customerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Customer name must contain at least 2 characters.")
    .max(150, "Customer name cannot exceed 150 characters."),

  email: optionalEmailSchema,

  phone: optionalPhoneSchema,

  street: z
    .string()
    .trim()
    .min(2, "Street address is required.")
    .max(200, "Street address cannot exceed 200 characters."),

  city: z
    .string()
    .trim()
    .min(2, "City is required.")
    .max(100, "City cannot exceed 100 characters."),

  state: z
    .string()
    .trim()
    .length(2, "State must be a 2-letter code.")
    .regex(/^[A-Za-z]{2}$/, "Enter a valid 2-letter state code.")
    .transform((value) => value.toUpperCase()),

  zipCode: z
    .string()
    .trim()
    .regex(/^\d{5}$/, "ZIP code must contain exactly 5 digits."),

  country: z
    .string()
    .trim()
    .min(2, "Country is required.")
    .max(100, "Country name is too long."),
});

export const updateCustomerSchema = customerSchema.extend({
  id: z.string().uuid("Invalid customer ID."),
});

export type CustomerFormValues = z.input<typeof customerSchema>;

export type ValidatedCustomer = z.output<typeof customerSchema>;

export type UpdateCustomerInput = z.input<typeof updateCustomerSchema>;
