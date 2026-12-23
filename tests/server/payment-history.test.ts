import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const state = {
    tenantId: "a1000000-0000-4000-8000-000000000001",
    otherTenantId: "b1000000-0000-4000-8000-000000000001",
    userId: "a2000000-0000-4000-8000-000000000001",
    role: "OWNER" as "OWNER" | "TECHNICIAN",
    invoiceId: "a3000000-0000-4000-8000-000000000001",
    invoice: null as null | {
      id: string;
      invoiceNumber: string;
      currency: string;
      totalCents: bigint;
      status: "SENT";
      payments: Array<{
        id: string;
        amountCents: bigint;
        currency: string;
        status: "SUCCEEDED" | "REFUNDED" | "PENDING";
        provider: "CASH";
        providerReference: string | null;
        providerTransactionId: string | null;
        failureCode: string | null;
        failureMessage: string | null;
        paidAt: Date | null;
        createdAt: Date;
        updatedAt: Date;
      }>;
    },
  };

  const context = {
    userId: state.userId,
    tenantId: state.tenantId,
    get role() {
      return state.role;
    },
  };

  const tx = {
    invoice: {
      findFirst: vi.fn(),
    },
  };

  const withAuthenticatedTenant = vi.fn(
    async (
      callback: (
        transaction: typeof tx,
        sessionContext: typeof context,
      ) => Promise<unknown>,
    ) => callback(tx, context),
  );

  return {
    state,
    context,
    tx,
    withAuthenticatedTenant,
  };
});

vi.mock("server-only", () => ({}));

vi.mock("@/lib/auth/with-authenticated-tenant", () => ({
  withAuthenticatedTenant: mocks.withAuthenticatedTenant,
}));

import {
  getInvoicePaymentHistory,
  InvoicePaymentHistoryNotFoundError,
} from "@/server/payments/payment-history-service";
import { PermissionDeniedError } from "@/lib/auth/permissions";

const now = new Date("2026-12-23T18:00:00.000Z");

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.tenantId = "a1000000-0000-4000-8000-000000000001";
  mocks.state.userId = "a2000000-0000-4000-8000-000000000001";
  mocks.state.role = "OWNER";
  mocks.state.invoice = {
    id: mocks.state.invoiceId,
    invoiceNumber: "INV-TEST",
    currency: "USD",
    totalCents: 5502n,
    status: "SENT",
    payments: [
      {
        id: "a4000000-0000-4000-8000-000000000001",
        amountCents: 2000n,
        currency: "USD",
        status: "SUCCEEDED",
        provider: "CASH",
        providerReference: "TEST-PARTIAL",
        providerTransactionId: null,
        failureCode: null,
        failureMessage: null,
        paidAt: now,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "a4000000-0000-4000-8000-000000000002",
        amountCents: 1000n,
        currency: "USD",
        status: "REFUNDED",
        provider: "CASH",
        providerReference: "TEST-REFUND",
        providerTransactionId: null,
        failureCode: null,
        failureMessage: null,
        paidAt: now,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "a4000000-0000-4000-8000-000000000003",
        amountCents: 500n,
        currency: "USD",
        status: "PENDING",
        provider: "CASH",
        providerReference: "TEST-PENDING",
        providerTransactionId: null,
        failureCode: null,
        failureMessage: null,
        paidAt: null,
        createdAt: now,
        updatedAt: now,
      },
    ],
  };

  mocks.tx.invoice.findFirst.mockImplementation(
    async ({ where }: { where: Record<string, unknown> }) => {
      if (
        where.id !== mocks.state.invoiceId ||
        where.tenantId !== mocks.state.tenantId
      ) {
        return null;
      }

      return mocks.state.invoice;
    },
  );
});

describe("payment history", () => {
  it("returns payment records and the correct outstanding balance", async () => {
    const result = await getInvoicePaymentHistory(
      mocks.state.invoiceId,
    );

    expect(result.payments).toHaveLength(3);
    expect(result.summary.successfulPaymentsCents).toBe(2000n);
    expect(result.summary.refundedPaymentsCents).toBe(1000n);
    expect(result.summary.outstandingBalanceCents).toBe(3502n);
  });

  it("never returns a negative outstanding balance", async () => {
    if (!mocks.state.invoice) {
      throw new Error("Test invoice fixture is missing.");
    }

    mocks.state.invoice.totalCents = 1000n;
    mocks.state.invoice.payments = [
      {
        ...mocks.state.invoice.payments[0],
        amountCents: 1500n,
      },
    ];

    const result = await getInvoicePaymentHistory(
      mocks.state.invoiceId,
    );

    expect(result.summary.outstandingBalanceCents).toBe(0n);
  });

  it("rejects history access from another tenant", async () => {
    mocks.context.tenantId = mocks.state.otherTenantId;

    await expect(
      getInvoicePaymentHistory(mocks.state.invoiceId),
    ).rejects.toBeInstanceOf(
      InvoicePaymentHistoryNotFoundError,
    );
  });

  it("rejects users without RECORD_PAYMENT permission", async () => {
    mocks.state.role = "TECHNICIAN";

    await expect(
      getInvoicePaymentHistory(mocks.state.invoiceId),
    ).rejects.toBeInstanceOf(PermissionDeniedError);
  });
});
