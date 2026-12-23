import "server-only";

import type { Prisma } from "@/generated/prisma/client";

import { calculateInvoiceTotals } from "@/server/invoices/invoice-totals";
import { generateInvoiceNumber } from "@/server/invoices/invoice-number";

export class InvoiceCreationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvoiceCreationError";
  }
}

export type InvoiceMaterialInput = {
  description: string;
  quantity: number;
  unitPriceCents: bigint;
};

export type InvoiceLaborInput = {
  description: string;
  laborMinutes: number;
  hourlyRateCents: bigint;
};

export type CreateInvoiceFromCompletedJobInput = {
  tenantId: string;
  jobId: string;
  currency?: string;
  taxRateBps: number;
  labor?: InvoiceLaborInput;
  materials?: InvoiceMaterialInput[];
};

/**
 * Creates a draft invoice for a completed job.
 *
 * Important:
 * - The job must belong to the supplied tenant.
 * - The job must already be completed.
 * - Only one invoice can exist for a job.
 * - All totals are recalculated on the server.
 * - Client-submitted totals are never accepted.
 *
 * The caller must execute this function inside an
 * authenticated, tenant-scoped transaction.
 */
export async function createInvoiceFromCompletedJob(
  tx: Prisma.TransactionClient,
  input: CreateInvoiceFromCompletedJobInput,
) {
  if (!input.tenantId || !input.jobId) {
    throw new InvoiceCreationError(
      "A tenant ID and job ID are required.",
    );
  }

  if (
    !Number.isInteger(input.taxRateBps) ||
    input.taxRateBps < 0 ||
    input.taxRateBps > 10000
  ) {
    throw new InvoiceCreationError(
      "Tax rate must be between 0 and 10000 basis points.",
    );
  }

  const currency = (input.currency ?? "USD").toUpperCase();

  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new InvoiceCreationError(
      "Currency must be a valid three-letter code.",
    );
  }

  const materials = input.materials ?? [];

  if (materials.length > 100) {
    throw new InvoiceCreationError(
      "An invoice cannot contain more than 100 material lines.",
    );
  }

  for (const material of materials) {
    if (!material.description.trim()) {
      throw new InvoiceCreationError(
        "Every material line requires a description.",
      );
    }

    if (
      !Number.isSafeInteger(material.quantity) ||
      material.quantity <= 0
    ) {
      throw new InvoiceCreationError(
        "Material quantity must be a positive whole number.",
      );
    }

    if (material.unitPriceCents < 0n) {
      throw new InvoiceCreationError(
        "Material unit price cannot be negative.",
      );
    }
  }

  if (input.labor) {
    if (!input.labor.description.trim()) {
      throw new InvoiceCreationError(
        "Labor requires a description.",
      );
    }

    if (
      !Number.isSafeInteger(input.labor.laborMinutes) ||
      input.labor.laborMinutes <= 0
    ) {
      throw new InvoiceCreationError(
        "Labor minutes must be a positive whole number.",
      );
    }

    if (input.labor.hourlyRateCents < 0n) {
      throw new InvoiceCreationError(
        "Hourly rate cannot be negative.",
      );
    }
  }

  if (!input.labor && materials.length === 0) {
    throw new InvoiceCreationError(
      "Add at least one labor or material line.",
    );
  }

  const job = await tx.job.findFirst({
    where: {
      id: input.jobId,
      tenantId: input.tenantId,
    },
    select: {
      id: true,
      customerId: true,
      title: true,
      status: true,
      invoice: {
        select: {
          id: true,
        },
      },
    },
  });

  if (!job) {
    throw new InvoiceCreationError(
      "The requested job could not be found.",
    );
  }

  if (job.status !== "COMPLETED") {
    throw new InvoiceCreationError(
      "An invoice can only be created from a completed job.",
    );
  }

  if (job.invoice) {
    throw new InvoiceCreationError(
      "An invoice already exists for this job.",
    );
  }

  const calculationLines = [
    ...(input.labor
      ? [
          {
            type: "LABOR" as const,
            description: input.labor.description.trim(),
            quantity: 1,
            unitPriceCents: null,
            laborMinutes: input.labor.laborMinutes,
            hourlyRateCents: input.labor.hourlyRateCents,
          },
        ]
      : []),

    ...materials.map((material) => ({
      type: "MATERIAL" as const,
      description: material.description.trim(),
      quantity: material.quantity,
      unitPriceCents: material.unitPriceCents,
      laborMinutes: null,
      hourlyRateCents: null,
    })),
  ];

  const totals = calculateInvoiceTotals({
    lines: calculationLines,
    taxRateBps: input.taxRateBps,
  });

  const invoice = await tx.invoice.create({
    data: {
      tenantId: input.tenantId,
      customerId: job.customerId,
      jobId: job.id,
      invoiceNumber: generateInvoiceNumber(),
      status: "DRAFT",
      currency,
      subtotalCents: totals.subtotalCents,
      taxRateBps: input.taxRateBps,
      taxCents: totals.taxCents,
      totalCents: totals.totalCents,

      lineItems: {
        create: calculationLines.map((line) => ({
          type: line.type,
          description: line.description,
          quantity: line.quantity,
          unitPriceCents:
            "unitPriceCents" in line
              ? line.unitPriceCents
              : null,
          laborMinutes:
            "laborMinutes" in line
              ? line.laborMinutes
              : null,
          hourlyRateCents:
            "hourlyRateCents" in line
              ? line.hourlyRateCents
              : null,
        })),
      },
    },
    include: {
      lineItems: true,
      customer: true,
      job: true,
    },
  });

  return invoice;
}