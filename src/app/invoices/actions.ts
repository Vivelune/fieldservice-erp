"use server";

import "server-only";

import { withAuthenticatedTenant } from "@/lib/auth/with-authenticated-tenant";
import { requirePermission } from "@/lib/auth/permissions";

import { listInvoices } from "@/server/invoices/list-invoices";
import { getInvoiceById } from "@/server/invoices/get-invoice-by-id";
import { issueInvoice } from "@/server/invoices/issue-invoice-service";
import { recordPayment } from "@/server/payments/payment-recording-service";
import { initiatePawaPayCheckout } from "@/server/payments/pawapay-checkout-service";
import { revalidatePath } from "next/cache";

type InvoiceStatus =
  | "DRAFT"
  | "SENT"
  | "PARTIALLY_PAID"
  | "PAID"
  | "VOID";

export type InvoiceListInput = {
  page?: number;
  pageSize?: number;
  status?: InvoiceStatus;
  search?: string;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * List invoices belonging to the authenticated tenant.
 * Financial records are restricted to company owners.
 */
export async function getInvoicesAction(input: InvoiceListInput = {}) {
  return withAuthenticatedTenant(async (tx, context) => {
    requirePermission(context.role, "CREATE_INVOICE");

    const page = Number.isInteger(input.page) && (input.page ?? 0) > 0
      ? input.page!
      : 1;

    const pageSize =
      Number.isInteger(input.pageSize) &&
      (input.pageSize ?? 0) > 0
        ? Math.min(input.pageSize!, 100)
        : 20;

    const search =
      typeof input.search === "string"
        ? input.search.trim().slice(0, 100)
        : undefined;

    return listInvoices(tx, {
      tenantId: context.tenantId,
      page,
      pageSize,
      status: input.status,
      search,
    });
  });
}

/**
 * Retrieve one invoice belonging to the authenticated tenant.
 */
export async function getInvoiceAction(invoiceId: string) {
  if (!UUID_REGEX.test(invoiceId)) {
    throw new Error("A valid invoice ID is required.");
  }

  return withAuthenticatedTenant(async (tx, context) => {
    requirePermission(context.role, "CREATE_INVOICE");

    return getInvoiceById(tx, {
      tenantId: context.tenantId,
      invoiceId,
    });
  });
}

export async function issueInvoiceAction(invoiceId: string) {
  const result = await issueInvoice(invoiceId);

  revalidatePath("/invoices");
  revalidatePath(`/invoices/${invoiceId}`);

  return result;
}

export async function recordPaymentAction(input: unknown) {
  const result = await recordPayment(input as never);

  revalidatePath("/invoices");
  revalidatePath(`/invoices/${result.invoice.id}`);

  return result;
}

export async function initiatePawaPayCheckoutAction(input: unknown) {
  if (
    typeof input !== "object" ||
    input === null ||
    !("invoiceId" in input) ||
    typeof input.invoiceId !== "string" ||
    !("countryCode" in input) ||
    typeof input.countryCode !== "string"
  ) {
    throw new Error("A valid invoice ID and country code are required.");
  }

  const result = await initiatePawaPayCheckout({
    invoiceId: input.invoiceId,
    countryCode: input.countryCode.trim().toUpperCase(),
  });

  revalidatePath("/invoices");
  revalidatePath(`/invoices/${input.invoiceId}`);

  return result;
}