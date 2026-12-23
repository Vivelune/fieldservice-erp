import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const state = {
    tenantId: "a1000000-0000-4000-8000-000000000001",
    invoiceId: "a3000000-0000-4000-8000-000000000001",
    checkoutId: "a5000000-0000-4000-8000-000000000001",
    paymentAmountCents: 5502n,
    paymentCurrency: "USD",
    eventStatus: "PENDING" as "PENDING" | "PROCESSED",
  };

  const tx = {
    $queryRaw: vi.fn(),
    payment: {
      findFirst: vi.fn(),
    },
  };

  const withSystemTenant = vi.fn(
    async (
      tenantId: string,
      callback: (transaction: typeof tx) => Promise<unknown>,
    ) => callback(tx),
  );

  const registerPaymentWebhookEvent = vi.fn(
    async () => ({
      event: {
        id: "a6000000-0000-4000-8000-000000000001",
        status: mocks.state.eventStatus,
      },
      alreadyRegistered: false,
    }),
  );
  const claimPaymentWebhookEvent = vi.fn(
    async () => ({
      id: "a6000000-0000-4000-8000-000000000001",
    }),
  );
  const markPaymentWebhookProcessed = vi.fn(async () => {});
  const applyPaymentWebhook = vi.fn(async () => {});

  return {
    state,
    tx,
    withSystemTenant,
    registerPaymentWebhookEvent,
    claimPaymentWebhookEvent,
    markPaymentWebhookProcessed,
    applyPaymentWebhook,
  };
});

vi.mock("server-only", () => ({}));

vi.mock("@/lib/tenancy/with-tenant", () => ({
  withSystemTenant: mocks.withSystemTenant,
}));

vi.mock("@/server/payments/payment-webhook-event-service", () => ({
  registerPaymentWebhookEvent: mocks.registerPaymentWebhookEvent,
}));

vi.mock("@/server/payments/payment-webhook-processing-service", () => ({
  claimPaymentWebhookEvent: mocks.claimPaymentWebhookEvent,
  markPaymentWebhookProcessed: mocks.markPaymentWebhookProcessed,
}));

vi.mock("@/server/payments/apply-payment-webhook", () => ({
  applyPaymentWebhook: mocks.applyPaymentWebhook,
}));

import {
  applyPawaPayCheckoutWebhook,
  PawaPayWebhookError,
} from "@/server/payments/pawapay-webhook-service";

function callback(overrides: Record<string, unknown> = {}) {
  return {
    checkoutId: mocks.state.checkoutId,
    status: "COMPLETED",
    clientReferenceId:
      `${mocks.state.tenantId}:${mocks.state.invoiceId}`,
    providerTransactionId: "PROVIDER-TXN-1",
    depositStatus: "COMPLETED",
    deposit: {
      status: "COMPLETED",
      amount: "55.02",
      currency: "USD",
      providerTransactionId: "PROVIDER-TXN-1",
    },
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.eventStatus = "PENDING";
  mocks.tx.$queryRaw.mockResolvedValue([
    { id: mocks.state.invoiceId },
  ]);
  mocks.tx.payment.findFirst.mockResolvedValue({
    id: "a4000000-0000-4000-8000-000000000001",
    amountCents: mocks.state.paymentAmountCents,
    currency: mocks.state.paymentCurrency,
    status: "PENDING",
  });
});

describe("PawaPay checkout webhook", () => {
  it("applies a valid completed notification", async () => {
    const result = await applyPawaPayCheckoutWebhook(callback());

    expect(result.processed).toBe(true);
    expect(mocks.applyPaymentWebhook).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        webhook: expect.objectContaining({
          paymentStatus: "SUCCEEDED",
          providerReference: mocks.state.checkoutId,
        }),
      }),
    );
  });

  it("marks a failed checkout notification as failed", async () => {
    await applyPawaPayCheckoutWebhook(
      callback({
        status: "FAILED",
        depositStatus: "FAILED",
        deposit: {
          status: "FAILED",
          amount: "55.02",
          currency: "USD",
          providerTransactionId: "PROVIDER-TXN-1",
          failureReason: {
            failureCode: "PAYMENT_NOT_APPROVED",
            failureMessage: "Payment was not approved.",
          },
        },
      }),
    );

    expect(mocks.applyPaymentWebhook).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        webhook: expect.objectContaining({
          paymentStatus: "FAILED",
        }),
      }),
    );
  });

  it("rejects amount mismatch", async () => {
    await expect(
      applyPawaPayCheckoutWebhook(
        callback({
          deposit: {
            status: "COMPLETED",
            amount: "55.03",
            currency: "USD",
            providerTransactionId: "PROVIDER-TXN-1",
          },
        }),
      ),
    ).rejects.toBeInstanceOf(PawaPayWebhookError);
    expect(mocks.applyPaymentWebhook).not.toHaveBeenCalled();
  });

  it("rejects currency mismatch", async () => {
    await expect(
      applyPawaPayCheckoutWebhook(
        callback({
          deposit: {
            status: "COMPLETED",
            amount: "55.02",
            currency: "EUR",
            providerTransactionId: "PROVIDER-TXN-1",
          },
        }),
      ),
    ).rejects.toBeInstanceOf(PawaPayWebhookError);
    expect(mocks.applyPaymentWebhook).not.toHaveBeenCalled();
  });

  it("ignores an already processed duplicate", async () => {
    mocks.state.eventStatus = "PROCESSED";

    const result = await applyPawaPayCheckoutWebhook(callback());

    expect(result.processed).toBe(false);
    expect(mocks.claimPaymentWebhookEvent).not.toHaveBeenCalled();
  });

  it("rejects an unknown payment reference", async () => {
    mocks.tx.payment.findFirst.mockResolvedValue(null);

    await expect(
      applyPawaPayCheckoutWebhook(callback()),
    ).rejects.toBeInstanceOf(PawaPayWebhookError);
    expect(mocks.applyPaymentWebhook).not.toHaveBeenCalled();
  });
});
