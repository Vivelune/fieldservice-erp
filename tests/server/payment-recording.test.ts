import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  let transactionQueue = Promise.resolve();

  const state = {
    tenantId: "a1000000-0000-4000-8000-000000000001",
    otherTenantId: "b1000000-0000-4000-8000-000000000001",
    userId: "a2000000-0000-4000-8000-000000000001",
    invoiceId: "a3000000-0000-4000-8000-000000000001",
    role: "OWNER" as "OWNER" | "TECHNICIAN",
    invoiceStatus: "SENT" as
      | "DRAFT"
      | "SENT"
      | "PARTIALLY_PAID"
      | "PAID"
      | "VOID",
    invoiceCurrency: "USD",
    totalCents: 5502n,
    payments: [] as Array<{
      id: string;
      tenantId: string;
      invoiceId: string;
      amountCents: bigint;
      currency: string;
      provider: "CASH" | "BANK_TRANSFER" | "OTHER";
      providerReference: string | null;
      status: "SUCCEEDED";
      paidAt: Date;
    }>,
    events: [] as Array<Record<string, unknown>>,
  };

  const context = {
    userId: state.userId,
    tenantId: state.tenantId,
    get role() {
      return state.role;
    },
  };

  const tx = {
    $queryRaw: vi.fn(),
    invoice: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    payment: {
      create: vi.fn(),
    },
    outboxEvent: {
      create: vi.fn(),
    },
  };

  const withAuthenticatedTenant = vi.fn(
    async (
      callback: (
        transaction: typeof tx,
        sessionContext: typeof context,
      ) => Promise<unknown>,
    ) => {
      const previous = transactionQueue;
      let release!: () => void;
      transactionQueue = new Promise<void>((resolve) => {
        release = resolve;
      });

      return previous.then(async () => {
        try {
          return await callback(tx, context);
        } finally {
          release();
        }
      });
    },
  );

  return {
    state,
    context,
    tx,
    withAuthenticatedTenant,
    resetTransactionQueue: () => {
      transactionQueue = Promise.resolve();
    },
  };
});

vi.mock("server-only", () => ({}));

vi.mock("@/lib/auth/with-authenticated-tenant", () => ({
  withAuthenticatedTenant: mocks.withAuthenticatedTenant,
}));

import {
  InvoiceNotPayableError,
  PaymentConflictError,
  recordPayment,
} from "@/server/payments/payment-recording-service";
import { PermissionDeniedError } from "@/lib/auth/permissions";

const validInput = {
  invoiceId: mocks.state.invoiceId,
  amountCents: 2000,
  currency: "USD",
  provider: "CASH" as const,
  providerReference: "TEST-PHASE7-PARTIAL",
};

function successfulPayments() {
  return mocks.state.payments.reduce(
    (total, payment) => total + payment.amountCents,
    0n,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.tenantId = "a1000000-0000-4000-8000-000000000001";
  mocks.state.userId = "a2000000-0000-4000-8000-000000000001";
  mocks.state.role = "OWNER";
  mocks.state.invoiceStatus = "SENT";
  mocks.state.invoiceCurrency = "USD";
  mocks.state.totalCents = 5502n;
  mocks.state.payments = [];
  mocks.state.events = [];
  mocks.resetTransactionQueue();
  mocks.tx.$queryRaw.mockResolvedValue([
    { id: mocks.state.invoiceId },
  ]);

  mocks.tx.invoice.findFirst.mockImplementation(
    async ({ where }: { where: Record<string, unknown> }) => {
      if (
        where.id !== mocks.state.invoiceId ||
        where.tenantId !== mocks.state.tenantId
      ) {
        return null;
      }

      return {
        id: mocks.state.invoiceId,
        invoiceNumber: "INV-TEST",
        totalCents: mocks.state.totalCents,
        currency: mocks.state.invoiceCurrency,
        status: mocks.state.invoiceStatus,
        payments: mocks.state.payments.map((payment) => ({
          amountCents: payment.amountCents,
          status: payment.status,
        })),
      };
    },
  );

  mocks.tx.payment.create.mockImplementation(
    async ({
      data,
    }: {
      data: {
        id: string;
        tenantId: string;
        invoiceId: string;
        amountCents: bigint;
        currency: string;
        provider: "CASH" | "BANK_TRANSFER" | "OTHER";
        providerReference: string | null;
        status: "SUCCEEDED";
        paidAt: Date;
      };
    }) => {
      if (
        data.providerReference &&
        mocks.state.payments.some(
          (payment) =>
            payment.provider === data.provider &&
            payment.providerReference === data.providerReference,
        )
      ) {
        const error = Object.assign(
          new Error("Unique constraint failed."),
          { code: "P2002" },
        );
        throw error;
      }

      const payment = {
        ...data,
      };

      mocks.state.payments.push(payment);
      return payment;
    },
  );

  mocks.tx.invoice.update.mockImplementation(
    async ({
      data,
    }: {
      data: {
        status: "PARTIALLY_PAID" | "PAID";
        paidAt: Date | null;
      };
    }) => {
      mocks.state.invoiceStatus = data.status;
      return {
        id: mocks.state.invoiceId,
        status: data.status,
        paidAt: data.paidAt,
      };
    },
  );

  mocks.tx.outboxEvent.create.mockImplementation(
    async ({ data }: { data: Record<string, unknown> }) => {
      mocks.state.events.push(data);
      return data;
    },
  );
});

describe("manual payment recording", () => {
  it("records a partial payment and returns the correct balance", async () => {
    const result = await recordPayment(validInput);

    expect(result.payment.amountCents).toBe(2000n);
    expect(result.invoice.status).toBe("PARTIALLY_PAID");
    expect(result.outstandingBalanceCents).toBe(3502n);
    expect(successfulPayments()).toBe(2000n);
    expect(mocks.state.events).toHaveLength(1);
  });

  it("accepts a full payment and sets a zero balance", async () => {
    const result = await recordPayment({
      ...validInput,
      amountCents: 5502,
      providerReference: "TEST-PHASE7-FULL",
    });

    expect(result.invoice.status).toBe("PAID");
    expect(result.outstandingBalanceCents).toBe(0n);
    expect(successfulPayments()).toBe(5502n);
  });

  it("rejects overpayment without creating a payment", async () => {
    await expect(
      recordPayment({
        ...validInput,
        amountCents: 5503,
      }),
    ).rejects.toBeInstanceOf(PaymentConflictError);

    expect(mocks.tx.payment.create).not.toHaveBeenCalled();
    expect(mocks.state.payments).toHaveLength(0);
  });

  it("prevents concurrent payments from overpaying the invoice", async () => {
    const first = recordPayment({
      ...validInput,
      amountCents: 3000,
      providerReference: "CONCURRENT-ONE",
    });
    const second = recordPayment({
      ...validInput,
      amountCents: 3000,
      providerReference: "CONCURRENT-TWO",
    });

    const results = await Promise.allSettled([first, second]);
    const fulfilled = results.filter(
      (result) => result.status === "fulfilled",
    );

    expect(fulfilled).toHaveLength(1);
    expect(mocks.state.payments).toHaveLength(1);
    expect(mocks.tx.$queryRaw).toHaveBeenCalledTimes(2);
    expect(
      mocks.tx.$queryRaw.mock.invocationCallOrder[0],
    ).toBeLessThan(
      mocks.tx.invoice.findFirst.mock.invocationCallOrder[0],
    );
    expect(
      mocks.state.totalCents - successfulPayments(),
    ).toBe(2502n);
  });

  it("rejects a repeated provider/reference with a payment conflict", async () => {
    await recordPayment(validInput);

    await expect(recordPayment(validInput)).rejects.toBeInstanceOf(
      PaymentConflictError,
    );
    expect(mocks.state.payments).toHaveLength(1);
  });

  it("accepts a request without a provider reference", async () => {
    const result = await recordPayment({
      invoiceId: validInput.invoiceId,
      amountCents: 1000,
      currency: "USD",
      provider: "CASH",
    });

    expect(result.payment.providerReference).toBeNull();
    expect(mocks.state.payments).toHaveLength(1);
  });

  it("rejects a currency that differs from the invoice currency", async () => {
    await expect(
      recordPayment({
        ...validInput,
        currency: "EUR",
      }),
    ).rejects.toBeInstanceOf(PaymentConflictError);

    expect(mocks.tx.payment.create).not.toHaveBeenCalled();
  });

  it("rejects payment from another tenant", async () => {
    mocks.context.tenantId = mocks.state.otherTenantId;

    await expect(recordPayment(validInput)).rejects.toBeInstanceOf(
      InvoiceNotPayableError,
    );
    expect(mocks.tx.payment.create).not.toHaveBeenCalled();
  });

  it("rejects users without RECORD_PAYMENT permission", async () => {
    mocks.state.role = "TECHNICIAN";

    await expect(recordPayment(validInput)).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
    expect(mocks.tx.payment.create).not.toHaveBeenCalled();
  });

  it.each(["DRAFT", "VOID"] as const)(
    "rejects payments against a %s invoice",
    async (status) => {
      mocks.state.invoiceStatus = status;

      await expect(recordPayment(validInput)).rejects.toBeInstanceOf(
        InvoiceNotPayableError,
      );
      expect(mocks.tx.payment.create).not.toHaveBeenCalled();
    },
  );
});
