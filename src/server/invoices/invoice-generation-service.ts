import "server-only";

import { randomUUID } from "node:crypto";

import { requirePermission } from "@/lib/auth/permissions";
import { withAuthenticatedTenant } from "@/lib/auth/with-authenticated-tenant";
import {
  calculateInvoiceTotals,
  type InvoiceCalculationLine,
} from "@/server/invoices/invoice-totals";

import {
  createDraftInvoiceSchema,
} from "@/lib/validations/invoice";

/**
 * PostgreSQL BIGINT maximum.
 *
 * Prisma stores invoice monetary totals as BigInt.
 */
const MAX_BIGINT = BigInt("9223372036854775807");

/**
 * Ensures monetary totals fit PostgreSQL BIGINT.
 */
function assertValidMoneyAmount(amount: bigint): void {
  if (amount < BigInt(0) || amount > MAX_BIGINT) {
    throw new Error(
      "The calculated invoice amount exceeds the supported monetary range.",
    );
  }
}

/**
 * Generates a tenant-unique invoice number.
 *
 * The UUID component makes collisions extremely unlikely.
 * The database unique constraint remains the final protection.
 */
function generateInvoiceNumber(): string {
  const date = new Date()
    .toISOString()
    .slice(0, 10)
    .replaceAll("-", "");

  return `INV-${date}-${randomUUID()}`;
}

/**
 * Creates a draft invoice from a completed job.
 *
 * Security:
 * - Requires an authenticated user.
 * - Requires CREATE_INVOICE permission.
 * - Uses the verified active tenant.
 * - Locks the job row during invoice creation.
 * - Never trusts browser-calculated totals.
 *
 * Reliability:
 * - Prevents duplicate invoices for a job.
 * - Creates invoice, line items and outbox event
 *   inside the same database transaction.
 */
export async function createDraftInvoice(input: unknown) {
  const parsed = createDraftInvoiceSchema.parse(input);

  return withAuthenticatedTenant(async (tx, context) => {
    requirePermission(
      context.role,
      "CREATE_INVOICE",
      "You do not have permission to create invoices.",
    );

    /**
     * Lock the job row.
     *
     * This prevents two concurrent requests from
     * creating invoices for the same completed job.
     */
    const lockedJobs = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM jobs
      WHERE tenant_id = ${context.tenantId}::uuid
        AND id = ${parsed.jobId}::uuid
      FOR UPDATE
    `;

    if (lockedJobs.length !== 1) {
      throw new Error("Job not found.");
    }

    /**
     * Retrieve the job inside the authenticated tenant.
     */
    const job = await tx.job.findFirst({
      where: {
        id: parsed.jobId,
        tenantId: context.tenantId,
      },
      select: {
        id: true,
        customerId: true,
        status: true,
      },
    });

    if (!job) {
      throw new Error("Job not found.");
    }

    /**
     * Only completed jobs can be invoiced.
     */
    if (job.status !== "COMPLETED") {
      throw new Error(
        "Only completed jobs can be invoiced.",
      );
    }

    /**
     * Prevent duplicate invoices for the same job.
     */
    const existingInvoice = await tx.invoice.findFirst({
      where: {
        tenantId: context.tenantId,
        jobId: job.id,
      },
      select: {
        id: true,
        invoiceNumber: true,
      },
    });

    if (existingInvoice) {
      throw new Error(
        `This job already has invoice ${existingInvoice.invoiceNumber}.`,
      );
    }

    const calculationLines: InvoiceCalculationLine[] = [
      {
        type: "LABOR",
        description: parsed.laborDescription,
        quantity: 1,
        unitPriceCents: null,
        laborMinutes: parsed.laborMinutes,
        hourlyRateCents: BigInt(parsed.hourlyRateCents),
      },
      ...parsed.materials.map((material) => ({
        type: "MATERIAL" as const,
        description: material.description,
        quantity: material.quantity,
        unitPriceCents: BigInt(material.unitPriceCents),
        laborMinutes: null,
        hourlyRateCents: null,
      })),
    ];

    const totals = calculateInvoiceTotals({
      lines: calculationLines,
      taxRateBps: parsed.taxRateBps,
    });

    /**
     * Validate all calculated monetary amounts.
     */
    for (const line of totals.lines) {
      assertValidMoneyAmount(line.totalCents);
    }
    assertValidMoneyAmount(totals.subtotalCents);
    assertValidMoneyAmount(totals.taxCents);
    assertValidMoneyAmount(totals.totalCents);

    /**
     * Generate invoice number.
     */
    const invoiceNumber = generateInvoiceNumber();

    /**
     * Create the invoice as a draft.
     *
     * PDF status starts as PENDING because the
     * future outbox/PDF worker will process it.
     */
    const invoice = await tx.invoice.create({
      data: {
        tenantId: context.tenantId,
        customerId: job.customerId,
        jobId: job.id,

        invoiceNumber,

        status: "DRAFT",
        currency: "USD",

        subtotalCents: totals.subtotalCents,
        taxRateBps: parsed.taxRateBps,
        taxCents: totals.taxCents,
        totalCents: totals.totalCents,

        pdfStatus: "PENDING",
      },
    });

    /**
     * Prepare invoice line items.
     *
     * Labor stores minutes and hourly rate.
     * Materials store quantity and unit price.
     */
    const lineItems = [
      {
        tenantId: context.tenantId,
        invoiceId: invoice.id,

        type: "LABOR" as const,
        description: parsed.laborDescription,

        quantity: 1,
        unitPriceCents: null,

        laborMinutes: parsed.laborMinutes,
        hourlyRateCents: BigInt(parsed.hourlyRateCents),
      },

      ...parsed.materials.map((material) => ({
        tenantId: context.tenantId,
        invoiceId: invoice.id,

        type: "MATERIAL" as const,
        description: material.description,

        quantity: material.quantity,
        unitPriceCents: BigInt(material.unitPriceCents),

        laborMinutes: null,
        hourlyRateCents: null,
      })),
    ];

    /**
     * Save all invoice line items.
     */
    await tx.invoiceLineItem.createMany({
      data: lineItems,
    });

    /**
     * Create an outbox event in the same transaction.
     *
     * The future outbox relay will use this event
     * to enqueue invoice PDF generation.
     */
    await tx.outboxEvent.create({
      data: {
        tenantId: context.tenantId,

        eventType: "invoice.created",

        payload: {
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          jobId: job.id,
          customerId: job.customerId,
          createdBy: context.userId,
        },
      },
    });

    /**
     * Return the complete saved invoice.
     */
    const completeInvoice = await tx.invoice.findFirst({
      where: {
        id: invoice.id,
        tenantId: context.tenantId,
      },
      include: {
        customer: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            street: true,
            city: true,
            state: true,
            zipCode: true,
            country: true,
          },
        },

        job: {
          select: {
            id: true,
            title: true,
            status: true,
            completedAt: true,
          },
        },

        lineItems: {
          orderBy: {
            createdAt: "asc",
          },
        },
      },
    });

    if (!completeInvoice) {
      throw new Error(
        "Invoice was created but could not be retrieved.",
      );
    }

    return completeInvoice;
  });
}