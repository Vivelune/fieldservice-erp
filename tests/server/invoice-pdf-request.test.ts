import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const state = {
    tenantId: "a1000000-0000-4000-8000-000000000001",
    userId: "a2000000-0000-4000-8000-000000000001",
    invoiceId: "a3000000-0000-4000-8000-000000000001",
    pdfStatus: "FAILED" as
      | "NOT_REQUESTED"
      | "PENDING"
      | "GENERATING"
      | "GENERATED"
      | "FAILED",
    invoiceStatus: "DRAFT" as "DRAFT" | "VOID",
    events: [] as Array<Record<string, unknown>>,
  };

  const context = {
    tenantId: state.tenantId,
    userId: state.userId,
    role: "OWNER" as const,
  };

  const tx = {
    $queryRaw: vi.fn(async () => [{ id: state.invoiceId }]),
    invoice: {
      findFirst: vi.fn(async () => ({
        id: state.invoiceId,
        invoiceNumber: "INV-TEST",
        status: state.invoiceStatus,
        pdfStatus: state.pdfStatus,
      })),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.pdfStatus = data.pdfStatus as typeof state.pdfStatus;
        return data;
      }),
    },
    outboxEvent: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.events.push(data);
        return data;
      }),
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
  requestInvoicePdf,
} from "@/server/invoices/invoice-pdf-request-service";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.pdfStatus = "FAILED";
  mocks.state.invoiceStatus = "DRAFT";
  mocks.state.events.length = 0;
});

describe("invoice PDF request", () => {
  it("creates a fresh outbox event for a failed invoice", async () => {
    const result = await requestInvoicePdf(mocks.state.invoiceId);

    expect(result).toEqual({
      requested: true,
      invoiceId: mocks.state.invoiceId,
      pdfStatus: "PENDING",
    });
    expect(mocks.state.events).toHaveLength(1);
    expect(mocks.state.events[0]).toMatchObject({
      eventType: "invoice.pdf.requested",
      payload: {
        invoiceId: mocks.state.invoiceId,
      },
    });
  });

  it("does not create duplicate requests while generation is pending", async () => {
    mocks.state.pdfStatus = "PENDING";

    const result = await requestInvoicePdf(mocks.state.invoiceId);

    expect(result.requested).toBe(false);
    expect(mocks.tx.outboxEvent.create).not.toHaveBeenCalled();
  });

  it("rejects PDF requests for void invoices", async () => {
    mocks.state.invoiceStatus = "VOID";

    await expect(
      requestInvoicePdf(mocks.state.invoiceId),
    ).rejects.toThrow("void invoice");
    expect(mocks.tx.outboxEvent.create).not.toHaveBeenCalled();
  });
});
