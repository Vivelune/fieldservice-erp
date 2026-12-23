import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const state = {
    tenantId: "a1000000-0000-4000-8000-000000000001",
    userId: "a2000000-0000-4000-8000-000000000001",
    jobId: "a6000000-0000-4000-8000-000000000001",
    customerId: "a4000000-0000-4000-8000-000000000001",
    role: "OWNER",
    jobStatus: "COMPLETED",
    existingInvoice: null as {
      id: string;
      invoiceNumber: string;
    } | null,
    createdInvoice: null as Record<string, unknown> | null,
    lineItems: [] as Array<Record<string, unknown>>,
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
    $queryRaw: vi.fn(async () => [{ id: state.jobId }]),

    job: {
      findFirst: vi.fn(async () => ({
        id: state.jobId,
        customerId: state.customerId,
        status: state.jobStatus,
      })),
    },

    invoice: {
      findFirst: vi.fn(
        async ({ where }: { where: Record<string, unknown> }) => {
          if ("jobId" in where) {
            return state.existingInvoice;
          }

          return state.createdInvoice;
        },
      ),

      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.createdInvoice = {
          id: "a7000000-0000-4000-8000-000000000001",
          ...data,
        };

        return state.createdInvoice;
      }),
    },

    invoiceLineItem: {
      createMany: vi.fn(
        async ({ data }: { data: Array<Record<string, unknown>> }) => {
          state.lineItems.push(...data);
          return { count: data.length };
        },
      ),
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

  const requirePermission = vi.fn();

  return {
    state,
    tx,
    withAuthenticatedTenant,
    requirePermission,
  };
});

vi.mock("server-only", () => ({}));

vi.mock("@/lib/auth/with-authenticated-tenant", () => ({
  withAuthenticatedTenant: mocks.withAuthenticatedTenant,
}));

vi.mock("@/lib/auth/permissions", () => ({
  requirePermission: mocks.requirePermission,
}));

import { createDraftInvoice } from "@/server/invoices/invoice-generation-service";

const validInput = {
  jobId: "a6000000-0000-4000-8000-000000000001",
  laborDescription: "Installation labor",
  laborMinutes: 120,
  hourlyRateCents: 5000,
  materials: [
    {
      description: "Cement",
      quantity: 10,
      unitPriceCents: 2500,
    },
  ],
  taxRateBps: 825,
};

beforeEach(() => {
  vi.clearAllMocks();

  mocks.state.jobStatus = "COMPLETED";
  mocks.state.existingInvoice = null;
  mocks.state.createdInvoice = null;
  mocks.state.lineItems.length = 0;
  mocks.state.events.length = 0;
});

describe("invoice generation service", () => {
  it("rejects invalid invoice input", async () => {
    await expect(
      createDraftInvoice({
        ...validInput,
        laborMinutes: 0,
      }),
    ).rejects.toThrow();

    expect(mocks.withAuthenticatedTenant).not.toHaveBeenCalled();
  });

  it("rejects jobs that are not completed", async () => {
    mocks.state.jobStatus = "IN_PROGRESS";

    await expect(
      createDraftInvoice(validInput),
    ).rejects.toThrow("Only completed jobs can be invoiced.");

    expect(mocks.tx.invoice.create).not.toHaveBeenCalled();
  });

  it("rejects jobs that already have an invoice", async () => {
    mocks.state.existingInvoice = {
      id: "a7000000-0000-4000-8000-000000000002",
      invoiceNumber: "INV-EXISTING-001",
    };

    await expect(
      createDraftInvoice(validInput),
    ).rejects.toThrow("This job already has invoice INV-EXISTING-001.");

    expect(mocks.tx.invoice.create).not.toHaveBeenCalled();
  });

  it("calculates labor, materials, tax and total correctly", async () => {
    const invoice = await createDraftInvoice(validInput);

    expect(invoice).toMatchObject({
      status: "DRAFT",
      currency: "USD",
      subtotalCents: BigInt(35000),
      taxRateBps: 825,
      taxCents: BigInt(2888),
      totalCents: BigInt(37888),
      pdfStatus: "PENDING",
    });
  });

  it("creates the labor and material invoice lines", async () => {
    await createDraftInvoice(validInput);

    expect(mocks.state.lineItems).toHaveLength(2);

    expect(mocks.state.lineItems[0]).toMatchObject({
      type: "LABOR",
      description: "Installation labor",
      quantity: 1,
      laborMinutes: 120,
      hourlyRateCents: BigInt(5000),
    });

    expect(mocks.state.lineItems[1]).toMatchObject({
      type: "MATERIAL",
      description: "Cement",
      quantity: 10,
      unitPriceCents: BigInt(2500),
    });
  });

  it("creates exactly one invoice.created outbox event", async () => {
    await createDraftInvoice(validInput);

    expect(mocks.state.events).toHaveLength(1);

    expect(mocks.state.events[0]).toMatchObject({
      tenantId: mocks.state.tenantId,
      eventType: "invoice.created",
    });
  });

  it("requests the CREATE_INVOICE permission", async () => {
    await createDraftInvoice(validInput);

    expect(mocks.requirePermission).toHaveBeenCalledWith(
      "OWNER",
      "CREATE_INVOICE",
      "You do not have permission to create invoices.",
    );
  });

  it("uses the authenticated tenant when creating the invoice", async () => {
    await createDraftInvoice(validInput);

    expect(mocks.tx.invoice.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenantId: mocks.state.tenantId,
          customerId: mocks.state.customerId,
        }),
      }),
    );
  });

  it("creates an invoice without material lines when none are supplied", async () => {
    await createDraftInvoice({
      ...validInput,
      materials: [],
      taxRateBps: 0,
    });

    expect(mocks.state.lineItems).toHaveLength(1);
    expect(mocks.state.lineItems[0]).toMatchObject({
      type: "LABOR",
    });
  });
});