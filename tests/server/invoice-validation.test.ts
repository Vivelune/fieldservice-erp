
import { describe, expect, it } from "vitest";

import {
  createDraftInvoiceSchema,
  invoiceMaterialSchema,
} from "@/lib/validations/invoice";

describe("invoiceMaterialSchema", () => {
  it("accepts a valid material line", () => {
    const result = invoiceMaterialSchema.safeParse({
      description: "Cement",
      quantity: 10,
      unitPriceCents: 2500,
    });

    expect(result.success).toBe(true);
  });

  it("rejects an empty material description", () => {
    const result = invoiceMaterialSchema.safeParse({
      description: "   ",
      quantity: 10,
      unitPriceCents: 2500,
    });

    expect(result.success).toBe(false);
  });

  it("rejects a zero quantity", () => {
    const result = invoiceMaterialSchema.safeParse({
      description: "Cement",
      quantity: 0,
      unitPriceCents: 2500,
    });

    expect(result.success).toBe(false);
  });

  it("rejects a fractional quantity", () => {
    const result = invoiceMaterialSchema.safeParse({
      description: "Cement",
      quantity: 1.5,
      unitPriceCents: 2500,
    });

    expect(result.success).toBe(false);
  });

  it("rejects negative unit prices", () => {
    const result = invoiceMaterialSchema.safeParse({
      description: "Cement",
      quantity: 10,
      unitPriceCents: -100,
    });

    expect(result.success).toBe(false);
  });

  it("rejects fractional unit prices", () => {
    const result = invoiceMaterialSchema.safeParse({
      description: "Cement",
      quantity: 10,
      unitPriceCents: 2500.5,
    });

    expect(result.success).toBe(false);
  });
});

describe("createDraftInvoiceSchema", () => {
  const validInvoice = {
    jobId: "550e8400-e29b-41d4-a716-446655440000",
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

  it("accepts a valid invoice", () => {
    const result = createDraftInvoiceSchema.safeParse(validInvoice);

    expect(result.success).toBe(true);
  });

  it("uses default labor description when omitted", () => {
    const result = createDraftInvoiceSchema.parse({
      ...validInvoice,
      laborDescription: undefined,
    });

    expect(result.laborDescription).toBe("Labor");
  });

  it("uses an empty materials list when omitted", () => {
    const result = createDraftInvoiceSchema.parse({
      ...validInvoice,
      materials: undefined,
    });

    expect(result.materials).toEqual([]);
  });

  it("uses zero tax when tax rate is omitted", () => {
    const result = createDraftInvoiceSchema.parse({
      ...validInvoice,
      taxRateBps: undefined,
    });

    expect(result.taxRateBps).toBe(0);
  });

  it("rejects an invalid job ID", () => {
    const result = createDraftInvoiceSchema.safeParse({
      ...validInvoice,
      jobId: "invalid-id",
    });

    expect(result.success).toBe(false);
  });

  it("rejects zero labor duration", () => {
    const result = createDraftInvoiceSchema.safeParse({
      ...validInvoice,
      laborMinutes: 0,
    });

    expect(result.success).toBe(false);
  });

  it("rejects negative hourly rates", () => {
    const result = createDraftInvoiceSchema.safeParse({
      ...validInvoice,
      hourlyRateCents: -100,
    });

    expect(result.success).toBe(false);
  });

  it("rejects fractional hourly rates", () => {
    const result = createDraftInvoiceSchema.safeParse({
      ...validInvoice,
      hourlyRateCents: 5000.5,
    });

    expect(result.success).toBe(false);
  });

  it("rejects tax rates above 100 percent", () => {
    const result = createDraftInvoiceSchema.safeParse({
      ...validInvoice,
      taxRateBps: 10001,
    });

    expect(result.success).toBe(false);
  });

  it("rejects more than 100 material lines", () => {
    const materials = Array.from({ length: 101 }, (_, index) => ({
      description: `Material ${index + 1}`,
      quantity: 1,
      unitPriceCents: 100,
    }));

    const result = createDraftInvoiceSchema.safeParse({
      ...validInvoice,
      materials,
    });

    expect(result.success).toBe(false);
  });
});
