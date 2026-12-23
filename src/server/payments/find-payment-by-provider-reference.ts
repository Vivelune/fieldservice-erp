import "server-only";

import type { Prisma } from "@/generated/prisma/client";

export interface FindPaymentByProviderReferenceInput {
  provider: "PAWAPAY" | "STRIPE";
  providerReference: string;
}

/**
 * Finds a payment using the reference supplied by the payment provider.
 *
 * The caller must execute this inside an appropriate database transaction.
 */
export async function findPaymentByProviderReference(
  tx: Prisma.TransactionClient,
  input: FindPaymentByProviderReferenceInput,
) {
  const providerReference = input.providerReference.trim();

  if (!providerReference) {
    throw new Error("Payment provider reference is required.");
  }

  return tx.payment.findFirst({
    where: {
      provider: input.provider,
      providerReference,
    },
    include: {
      invoice: {
        select: {
          id: true,
          tenantId: true,
          invoiceNumber: true,
          status: true,
          currency: true,
          totalCents: true,
        },
      },
    },
  });
}