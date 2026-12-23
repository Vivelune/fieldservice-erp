import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  recordPayment: vi.fn(),
  getInvoicePaymentHistory: vi.fn(),
}));

vi.mock("@/server/payments/payment-recording-service", () => {
  class PaymentValidationError extends Error {}
  class InvoiceNotPayableError extends Error {}
  class PaymentConflictError extends Error {}

  return {
    PaymentValidationError,
    InvoiceNotPayableError,
    PaymentConflictError,
    recordPayment: mocks.recordPayment,
  };
});

vi.mock("@/server/payments/payment-history-service", () => {
  class InvoicePaymentHistoryNotFoundError extends Error {}

  return {
    InvoicePaymentHistoryNotFoundError,
    getInvoicePaymentHistory: mocks.getInvoicePaymentHistory,
  };
});

vi.mock("@/lib/auth/with-authenticated-tenant", () => {
  class AuthenticationRequiredError extends Error {}
  class ActiveTenantRequiredError extends Error {}

  return {
    AuthenticationRequiredError,
    ActiveTenantRequiredError,
  };
});

vi.mock("@/lib/auth/permissions", () => {
  class PermissionDeniedError extends Error {}

  return {
    PermissionDeniedError,
  };
});

import {
  PaymentConflictError,
} from "@/server/payments/payment-recording-service";
import {
  InvoicePaymentHistoryNotFoundError,
} from "@/server/payments/payment-history-service";
import { POST as recordPaymentRoute } from "@/app/api/payments/route";
import {
  GET as paymentHistoryRoute,
} from "@/app/api/invoices/[invoiceId]/payments/route";

const invoiceId = "a3000000-0000-4000-8000-000000000001";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("payment API routes", () => {
  it("records a payment and serializes bigint values", async () => {
    mocks.recordPayment.mockResolvedValue({
      payment: {
        id: "a4000000-0000-4000-8000-000000000001",
        amountCents: 2000n,
      },
      invoice: {
        status: "PARTIALLY_PAID",
      },
      outstandingBalanceCents: 3502n,
    });

    const response = await recordPaymentRoute(
      new Request("http://localhost/api/payments", {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({
          invoiceId,
          amountCents: 2000,
          currency: "USD",
          provider: "CASH",
        }),
      }),
    );

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({
      payment: {
        amountCents: "2000",
      },
      outstandingBalanceCents: "3502",
    });
  });

  it("maps payment conflicts to HTTP 409", async () => {
    mocks.recordPayment.mockRejectedValue(
      new PaymentConflictError("Payment exceeds the outstanding balance."),
    );

    const response = await recordPaymentRoute(
      new Request("http://localhost/api/payments", {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({
          invoiceId,
          amountCents: 6000,
          currency: "USD",
          provider: "CASH",
        }),
      }),
    );

    expect(response.status).toBe(409);
  });

  it("returns serialized payment history", async () => {
    mocks.getInvoicePaymentHistory.mockResolvedValue({
      invoice: {
        id: invoiceId,
        totalCents: 5502n,
      },
      payments: [],
      summary: {
        outstandingBalanceCents: 3502n,
      },
    });

    const response = await paymentHistoryRoute(
      new Request(
        `http://localhost/api/invoices/${invoiceId}/payments`,
      ),
      {
        params: Promise.resolve({ invoiceId }),
      },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      invoice: {
        totalCents: "5502",
      },
      summary: {
        outstandingBalanceCents: "3502",
      },
    });
  });

  it("maps missing invoice history to HTTP 404", async () => {
    mocks.getInvoicePaymentHistory.mockRejectedValue(
      new InvoicePaymentHistoryNotFoundError(),
    );

    const response = await paymentHistoryRoute(
      new Request(
        `http://localhost/api/invoices/${invoiceId}/payments`,
      ),
      {
        params: Promise.resolve({ invoiceId }),
      },
    );

    expect(response.status).toBe(404);
  });
});
