import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const state = {
    tenantId: "a1000000-0000-4000-8000-000000000001",
    userId: "a2000000-0000-4000-8000-000000000001",
    invoiceId: "a3000000-0000-4000-8000-000000000001",
    status: "SENT" as "DRAFT" | "SENT" | "PAID" | "VOID",
    currency: "USD",
    totalCents: 5502n,
    paidCents: 0n,
    pendingPayment: null as null | {
      id: string;
      providerReference: string | null;
      checkoutUrl: string | null;
    },
  };

  const context = {
    tenantId: state.tenantId,
    userId: state.userId,
    role: "OWNER" as const,
  };

  const tx = {
    $queryRaw: vi.fn(),
    invoice: {
      findFirst: vi.fn(),
    },
    payment: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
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

vi.mock("@/lib/auth/permissions", () => ({
  requirePermission: vi.fn(),
}));

import {
  initiatePawaPayCheckout,
  PawaPayConfigurationError,
} from "@/server/payments/pawapay-checkout-service";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.status = "SENT";
  mocks.state.currency = "USD";
  mocks.state.totalCents = 5502n;
  mocks.state.paidCents = 0n;
  mocks.state.pendingPayment = null;

  mocks.tx.$queryRaw.mockResolvedValue([
    { id: mocks.state.invoiceId },
  ]);
  mocks.tx.invoice.findFirst.mockImplementation(async () => ({
    id: mocks.state.invoiceId,
    currency: mocks.state.currency,
    status: mocks.state.status,
    totalCents: mocks.state.totalCents,
    payments:
      mocks.state.paidCents > 0n
        ? [{ amountCents: mocks.state.paidCents }]
        : [],
  }));
  mocks.tx.payment.findFirst.mockImplementation(async () =>
    mocks.state.pendingPayment,
  );
  mocks.tx.payment.create.mockImplementation(
    async ({ data }: { data: Record<string, unknown> }) => {
      mocks.state.pendingPayment = {
        id: "a4000000-0000-4000-8000-000000000001",
        providerReference: String(data.providerReference),
        checkoutUrl: null,
      };

      return mocks.state.pendingPayment;
    },
  );
  mocks.tx.payment.update.mockImplementation(
    async ({ data }: { data: Record<string, unknown> }) => {
      if (mocks.state.pendingPayment) {
        mocks.state.pendingPayment.checkoutUrl =
          typeof data.checkoutUrl === "string"
            ? data.checkoutUrl
            : null;
      }

      return mocks.state.pendingPayment;
    },
  );

  process.env.PAWAPAY_API_BASE_URL =
    "https://api.sandbox.pawapay.io";
  process.env.PAWAPAY_API_TOKEN = "test-token";
  process.env.PAWAPAY_RETURN_URL =
    "http://localhost:3000/invoices";
});

describe("PawaPay checkout initiation", () => {
  it("creates a pending payment and returns an accepted redirect", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body));

        return {
          ok: true,
          status: 200,
          json: async () => ({
            checkoutId: body.checkoutId,
            status: "ACCEPTED",
            redirectUrl:
              "https://checkout.sandbox.pawapay.io/test",
            checkoutCode: "test-code",
          }),
        };
      }),
    );

    const result = await initiatePawaPayCheckout({
      invoiceId: mocks.state.invoiceId,
      countryCode: "ZWE",
    });

    expect(result.redirectUrl).toBe(
      "https://checkout.sandbox.pawapay.io/test",
    );
    expect(mocks.tx.payment.create).toHaveBeenCalledTimes(1);
    expect(mocks.tx.payment.update).toHaveBeenCalledTimes(1);
  });

  it("reuses an existing pending checkout", async () => {
    mocks.state.pendingPayment = {
      id: "a4000000-0000-4000-8000-000000000001",
      providerReference:
        "a5000000-0000-4000-8000-000000000001",
      checkoutUrl:
        "https://checkout.sandbox.pawapay.io/existing",
    };

    const result = await initiatePawaPayCheckout({
      invoiceId: mocks.state.invoiceId,
      countryCode: "ZWE",
    });

    expect(result.redirectUrl).toBe(
      "https://checkout.sandbox.pawapay.io/existing",
    );
    expect(mocks.tx.payment.create).not.toHaveBeenCalled();
  });

  it("fails safely when PawaPay configuration is missing", async () => {
    delete process.env.PAWAPAY_API_TOKEN;

    await expect(
      initiatePawaPayCheckout({
        invoiceId: mocks.state.invoiceId,
        countryCode: "ZWE",
      }),
    ).rejects.toBeInstanceOf(PawaPayConfigurationError);
  });
});
