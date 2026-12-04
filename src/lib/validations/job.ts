
import { z } from "zod";

const optionalUuidSchema = z.preprocess(
  (value) => (value === "" || value === null ? undefined : value),
  z.string().uuid("Invalid technician ID.").optional(),
);

const optionalDateSchema = z.preprocess(
  (value) => (value === "" || value === null ? undefined : value),
  z
    .string()
    .refine(
      (value) => !Number.isNaN(Date.parse(value)),
      "Enter a valid scheduled date and time.",
    )
    .transform((value) => new Date(value))
    .optional(),
);

export const jobSchema = z.object({
  customerId: z.string().uuid("Please select a valid customer."),

  assignedToId: optionalUuidSchema,

  title: z
    .string()
    .trim()
    .min(3, "Job title must contain at least 3 characters.")
    .max(200, "Job title cannot exceed 200 characters."),

  description: z
    .string()
    .trim()
    .min(5, "Please provide a job description.")
    .max(10000, "Job description is too long."),

  scheduledAt: optionalDateSchema,

  priority: z.enum(["LOW", "NORMAL", "URGENT"], {
    error: "Please select a valid job priority.",
  }),
});

export type JobFormValues = z.input<typeof jobSchema>;

export type ValidatedJob = z.output<typeof jobSchema>;
