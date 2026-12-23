import { describe, expect, it } from "vitest";

import {
  calculateInvoiceTotals,
} from "@/server/invoices/invoice-totals";

describe("Invoice totals", () => {
  it("calculates material lines correctly", () => {
    const result = calculateInvoiceTotals({
      lines: [
        {
          type: "MATERIAL",
          description: "Replacement parts",
          quantity: 2,
          unitPriceCents: 1500n,
          laborMinutes: null,
          hourlyRateCents: null,
        },
      ],
      taxRateBps: 0,
    });

    expect(result.subtotalCents).toBe(3000n);
    expect(result.taxCents).toBe(0n);
    expect(result.totalCents).toBe(3000n);
  });

  it("calculates labor lines correctly", () => {
    const result = calculateInvoiceTotals({
      lines: [
        {
          type: "LABOR",
          description: "Technician labor",
          quantity: 1,
          unitPriceCents: null,
          laborMinutes: 120,
          hourlyRateCents: 3000n,
        },
      ],
      taxRateBps: 0,
    });

    expect(result.subtotalCents).toBe(6000n);
    expect(result.totalCents).toBe(6000n);
  });

  it("calculates subtotal, tax and total together", () => {
    const result = calculateInvoiceTotals({
      lines: [
        {
          type: "MATERIAL",
          description: "Parts",
          quantity: 1,
          unitPriceCents: 1999n,
          laborMinutes: null,
          hourlyRateCents: null,
        },
      ],
      taxRateBps: 825,
    });

    expect(result.subtotalCents).toBe(1999n);
    expect(result.taxCents).toBe(165n);
    expect(result.totalCents).toBe(2164n);
  });

  it("supports invoices with multiple line types", () => {
    const result = calculateInvoiceTotals({
      lines: [
        {
          type: "MATERIAL",
          description: "Parts",
          quantity: 2,
          unitPriceCents: 1000n,
          laborMinutes: null,
          hourlyRateCents: null,
        },
        {
          type: "LABOR",
          description: "Repair work",
          quantity: 1,
          unitPriceCents: null,
          laborMinutes: 60,
          hourlyRateCents: 5000n,
        },
        {
          type: "OTHER",
          description: "Transport",
          quantity: 1,
          unitPriceCents: 1500n,
          laborMinutes: null,
          hourlyRateCents: null,
        },
      ],
      taxRateBps: 0,
    });

    expect(result.subtotalCents).toBe(8500n);
    expect(result.totalCents).toBe(8500n);
    expect(result.lines).toHaveLength(3);
  });

  it("rejects invoices without line items", () => {
    expect(() =>
      calculateInvoiceTotals({
        lines: [],
        taxRateBps: 0,
      }),
    ).toThrow();
  });

  it("rejects labor lines missing their hourly rate", () => {
    expect(() =>
      calculateInvoiceTotals({
        lines: [
          {
            type: "LABOR",
            description: "Labor",
            quantity: 1,
            unitPriceCents: null,
            laborMinutes: 60,
            hourlyRateCents: null,
          },
        ],
        taxRateBps: 0,
      }),
    ).toThrow();
  });
});