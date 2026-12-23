import "server-only";

import type { Prisma } from "@/generated/prisma/client";

export type ListInvoicesInput = {
  tenantId: string;
  page?: number;
  pageSize?: number;
  status?: "DRAFT" | "SENT" | "PARTIALLY_PAID" | "PAID" | "VOID";
  search?: string;
};

export async function listInvoices(
  tx: Prisma.TransactionClient,
  input: ListInvoicesInput,
) {
  const page = input.page ?? 1;
  const pageSize = input.pageSize ?? 20;

  if (!Number.isInteger(page) || page < 1) {
    throw new Error("Invalid invoice page.");
  }

  if (
    !Number.isInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 100
  ) {
    throw new Error("Invoice page size must be between 1 and 100.");
  }

  const search = input.search?.trim();

  const where: Prisma.InvoiceWhereInput = {
    tenantId: input.tenantId,

    ...(input.status
      ? { status: input.status }
      : {}),

    ...(search
      ? {
          OR: [
            {
              invoiceNumber: {
                contains: search,
                mode: "insensitive",
              },
            },
            {
              customer: {
                name: {
                  contains: search,
                  mode: "insensitive",
                },
              },
            },
          ],
        }
      : {}),
  };

  const [invoices, totalCount] = await Promise.all([
    tx.invoice.findMany({
      where,
      orderBy: [
        { createdAt: "desc" },
        { id: "desc" },
      ],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        invoiceNumber: true,
        status: true,
        currency: true,
        subtotalCents: true,
        taxRateBps: true,
        taxCents: true,
        totalCents: true,
        issuedAt: true,
        dueAt: true,
        paidAt: true,
        pdfStatus: true,
        createdAt: true,

        customer: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
          },
        },

        job: {
          select: {
            id: true,
            title: true,
            status: true,
          },
        },

        _count: {
          select: {
            lineItems: true,
            payments: true,
          },
        },
      },
    }),

    tx.invoice.count({ where }),
  ]);

  return {
    invoices: invoices.map((invoice) => ({
      ...invoice,
      subtotalCents: invoice.subtotalCents.toString(),
      taxCents: invoice.taxCents.toString(),
      totalCents: invoice.totalCents.toString(),
    })),

    pagination: {
      page,
      pageSize,
      totalCount,
      totalPages: Math.ceil(totalCount / pageSize),
    },
  };
}