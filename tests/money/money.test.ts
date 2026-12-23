import { describe, expect, it } from "vitest";

import {
  computeLineTotal,
  computeSubtotal,
  computeTax,
  computeTotal,
  formatCents,
} from "@/server/money";

const calculateLineTotal = computeLineTotal as (
  input:
    | { quantity: number; unitPriceCents: bigint }
    | { laborMinutes: number; hourlyRateCents: bigint },
) => bigint;

describe("Money calculation engine", () => {
  describe("computeLineTotal", () => {
    it("calculates a material line correctly", () => {
      const result = calculateLineTotal({
        quantity: 3,
        unitPriceCents: BigInt("1500"),
      });

      expect(result).toBe(4500n);
    });

    it("calculates a zero-value line", () => {
      const result = calculateLineTotal({
        quantity: 5,
        unitPriceCents: 0n,
      });

      expect(result).toBe(0n);
    });

    it("calculates labor using minutes and hourly rate", () => {
      const result = calculateLineTotal({
        laborMinutes: 120,
        hourlyRateCents: 3000n,
      });

      expect(result).toBe(6000n);
    });

    it("rounds labor to the nearest cent", () => {
      const result = calculateLineTotal({
        laborMinutes: 1,
        hourlyRateCents: 100n,
      });

      expect(result).toBe(2n);
    });

    it("supports large monetary values", () => {
      const result = calculateLineTotal({
        quantity: 1000,
        unitPriceCents: 999999999999n,
      });

      expect(result).toBe(999999999999000n);
    });

    it("rejects negative quantities", () => {
      expect(() =>
        calculateLineTotal({
          quantity: -1,
          unitPriceCents: BigInt("100"),
        }),
      ).toThrow();
    });

    it("rejects negative unit prices", () => {
      expect(() =>
        calculateLineTotal({
          quantity: 1,
          unitPriceCents: BigInt("-100"),
        }),
      ).toThrow();
    });
  });

  describe("computeSubtotal", () => {
    it("calculates the subtotal of multiple lines", () => {
      const subtotal = computeSubtotal([
        {
          quantity: 2,
          unitPriceCents: BigInt("1500"),
        },
        {
          quantity: 1,
          unitPriceCents: BigInt("2500"),
        },
        {
          quantity: 3,
          unitPriceCents: BigInt("500"),
        },
      ]);

      expect(subtotal).toBe(BigInt("7000"));
    });

    it("returns zero for an empty invoice", () => {
      expect(computeSubtotal([])).toBe(BigInt("0"));
    });

    it("supports many invoice lines", () => {
      const lines = Array.from(
        { length: 1000 },
        () => ({
          quantity: 1,
          unitPriceCents: BigInt("100"),
        }),
      );

      expect(computeSubtotal(lines)).toBe(BigInt("100000"));
    });
  });

  describe("computeTax", () => {
    it("calculates 8.25% tax on $19.99 correctly", () => {
      const tax = computeTax(BigInt("1999"), 825);

      expect(tax).toBe(BigInt("165"));
    });

    it("returns zero tax for a zero tax rate", () => {
      expect(computeTax(BigInt("1999"), 0)).toBe(BigInt("0"));
    });

    it("returns zero tax for a zero subtotal", () => {
      expect(computeTax(BigInt("0"), 825)).toBe(BigInt("0"));
    });

    it("rounds half-cent tax amounts upward", () => {
      expect(computeTax(BigInt("100"), 50)).toBe(BigInt("1"));
    });

    it("rejects negative tax rates", () => {
      expect(() => computeTax(BigInt("1000"), -100)).toThrow();
    });
  });

  describe("computeTotal", () => {
    it("adds subtotal and tax correctly", () => {
      expect(computeTotal(BigInt("1999"), BigInt("165"))).toBe(BigInt("2164"));
    });

    it("handles zero totals", () => {
      expect(computeTotal(BigInt("0"), BigInt("0"))).toBe(BigInt("0"));
    });
  });

  describe("formatCents", () => {
    it("formats USD correctly", () => {
      expect(formatCents(BigInt("1999"), "USD", "en-US")).toBe("$19.99");
    });

    it("formats zero correctly", () => {
      expect(formatCents(BigInt("0"), "USD", "en-US")).toBe("$0.00");
    });

    it("formats large bigint amounts without losing cents", () => {
      expect(
        formatCents(BigInt("900719925474099399"), "USD", "en-US"),
      ).toBe("$9,007,199,254,740,993.99");
    });

    it("rejects invalid currency codes", () => {
      expect(() => formatCents(1000, "INVALID")).toThrow();
    });
  });
});