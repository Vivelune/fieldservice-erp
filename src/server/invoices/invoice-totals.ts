import "server-only";

import {
  computeLineTotal,
  computeSubtotal,
  computeTax,
  computeTotal,
  type InvoiceLineInput,
} from "@/server/money";

export type InvoiceCalculationLine = {
  type: "MATERIAL" | "LABOR" | "OTHER";
  description: string;
  quantity: number;
  unitPriceCents: bigint | null;
  laborMinutes: number | null;
  hourlyRateCents: bigint | null;
};

export type CalculatedInvoiceLine = {
  description: string;
  type: "MATERIAL" | "LABOR" | "OTHER";
  totalCents: bigint;
};

export type InvoiceTotals = {
  lines: CalculatedInvoiceLine[];
  subtotalCents: bigint;
  taxRateBps: number;
  taxCents: bigint;
  totalCents: bigint;
};

function toMoneyInput(
  line: InvoiceCalculationLine,
): InvoiceLineInput {
  if (line.type === "LABOR") {
    if (
      line.laborMinutes === null ||
      line.hourlyRateCents === null
    ) {
      throw new Error(
        "Labor lines require labor minutes and an hourly rate.",
      );
    }

    return {
      laborMinutes: line.laborMinutes,
      hourlyRateCents: line.hourlyRateCents,
    };
  }

  if (line.unitPriceCents === null) {
    throw new Error(
      "Material and other lines require a unit price.",
    );
  }

  return {
    quantity: line.quantity,
    unitPriceCents: line.unitPriceCents,
  };
}

export function calculateInvoiceTotals(
  input: {
    lines: readonly InvoiceCalculationLine[];
    taxRateBps: number;
  },
): InvoiceTotals {
  if (
    !Number.isSafeInteger(input.taxRateBps) ||
    input.taxRateBps < 0
  ) {
    throw new RangeError("Invalid invoice tax rate.");
  }

  if (input.lines.length === 0) {
    throw new Error("An invoice must contain at least one line.");
  }

  const calculatedLines = input.lines.map((line) => {
    const moneyInput = toMoneyInput(line);

    return {
      description: line.description,
      type: line.type,
      totalCents: computeLineTotal(moneyInput),
    };
  });

  const moneyLines = input.lines.map(toMoneyInput);

  const subtotalCents = computeSubtotal(moneyLines);

  const taxCents = computeTax(
    subtotalCents,
    input.taxRateBps,
  );

  const totalCents = computeTotal(
    subtotalCents,
    taxCents,
  );

  return {
    lines: calculatedLines,
    subtotalCents,
    taxRateBps: input.taxRateBps,
    taxCents,
    totalCents,
  };
}