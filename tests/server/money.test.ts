import { describe, expect, it } from "vitest";

import {
  computeLineTotal,
  computeSubtotal,
  computeTax,
  computeTotal,
  formatCents,
} from "@/server/money";

describe("Money calculations", () => {
  describe("computeLineTotal", () => {
    it("calculates a normal line total", () => {
      expect(computeLineTotal(2, 1999)).toBe(3998);
    });

    it("handles zero quantity", () => {
      expect(computeLineTotal(0, 1999)).toBe(0);
    });

    it("handles zero unit price", () => {
      expect(computeLineTotal(5, 0)).toBe(0);
    });

    it("supports fractional quantities", () => {
      expect(computeLineTotal(1.5, 1999)).toBe(2999);
    });

    it("rounds exact half-cent values upward", () => {
      expect(computeLineTotal(0.5, 1999)).toBe(1000);
    });

    it("handles large monetary values", () => {
      expect(computeLineTotal(100, 1_000_000)).toBe(
        100_000_000,
      );
    });

    it("rejects negative quantities", () => {
      expect(() => computeLineTotal(-1, 1000)).toThrow(
        RangeError,
      );
    });

    it("rejects invalid unit prices", () => {
      expect(() => computeLineTotal(1, -100)).toThrow(
        RangeError,
      );
    });

    it("rejects non-finite quantities", () => {
      expect(() => computeLineTotal(Infinity, 1000)).toThrow(
        RangeError,
      );
    });
  });

  describe("computeSubtotal", () => {
    it("calculates a subtotal", () => {
      expect(computeSubtotal([1000, 2000, 3000])).toBe(
        6000,
      );
    });

    it("returns zero for an empty invoice", () => {
      expect(computeSubtotal([])).toBe(BigInt(0));
    });

    it("handles many invoice line items", () => {
      const items = Array.from(
        { length: 10_000 },
        () => 1999,
      );

      expect(computeSubtotal(items)).toBe(19_990_000);
    });

    it("rejects negative line totals", () => {
      expect(() => computeSubtotal([1000, -500])).toThrow(
        RangeError,
      );
    });

    it("rejects unsafe monetary values", () => {
      expect(() =>
        computeSubtotal([Number.MAX_SAFE_INTEGER, 1]),
      ).toThrow(RangeError);
    });
  });

  describe("computeTax", () => {
    it("calculates 8.25% tax on $19.99 correctly", () => {
      expect(computeTax(1999, 825)).toBe(165);
    });

    it("calculates zero tax", () => {
      expect(computeTax(1999, 0)).toBe(0);
    });

    it("calculates 10% tax", () => {
      expect(computeTax(10000, 1000)).toBe(1000);
    });

    it("rounds half-cent tax values upward", () => {
      expect(computeTax(1, 5000)).toBe(1);
    });

    it("handles large invoice amounts", () => {
      expect(computeTax(100_000_000, 1000)).toBe(
        10_000_000,
      );
    });

    it("rejects negative tax rates", () => {
      expect(() => computeTax(10000, -100)).toThrow(
        RangeError,
      );
    });
  });

  describe("computeTotal", () => {
    it("calculates the invoice total", () => {
      expect(computeTotal(1999, 165)).toBe(2164);
    });

    it("handles zero amounts", () => {
      expect(computeTotal(0, 0)).toBe(0);
    });

    it("rejects negative values", () => {
      expect(() => computeTotal(1000, -100)).toThrow(
        RangeError,
      );
    });

    it("rejects totals exceeding safe integer limits", () => {
      expect(() =>
        computeTotal(Number.MAX_SAFE_INTEGER, 1),
      ).toThrow(RangeError);
    });
  });

  describe("formatCents", () => {
    it("formats USD correctly", () => {
      expect(formatCents(1999, "USD", "en-US")).toBe(
        "$19.99",
      );
    });

    it("formats EUR correctly", () => {
      expect(formatCents(1999, "EUR", "en-US")).toBe(
        "€19.99",
      );
    });

    it("formats zero correctly", () => {
      expect(formatCents(0, "USD", "en-US")).toBe(
        "$0.00",
      );
    });

    it("rejects unsafe integer amounts", () => {
      expect(() =>
        formatCents(Number.MAX_SAFE_INTEGER + 1),
      ).toThrow(RangeError);
    });
  });
});