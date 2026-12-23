import "server-only";

/**
 * All monetary calculations use integer cents.
 *
 * Examples:
 * $10.50 = 1050 cents
 * $19.99 = 1999 cents
 *
 * BigInt prevents precision errors and supports large values.
 */

export type ProductLineInput = {
  quantity: number;
  unitPriceCents: bigint;
};

export type LaborLineInput = {
  laborMinutes: number;
  hourlyRateCents: bigint;
};

export type InvoiceLineInput = ProductLineInput | LaborLineInput;

const MAX_SAFE_INTEGER_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

function assertNonNegativeBigInt(
  value: bigint,
  fieldName: string,
): void {
  if (typeof value !== "bigint") {
    throw new TypeError(`${fieldName} must be a bigint.`);
  }

  if (value < BigInt(0)) {
    throw new RangeError(`${fieldName} cannot be negative.`);
  }
}

function assertNonNegativeInteger(
  value: number,
  fieldName: string,
): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(
      `${fieldName} must be a non-negative safe integer.`,
    );
  }
}

/**
 * Rounds a positive fraction to the nearest integer.
 * Half-cent values are rounded up.
 */
function divideAndRound(
  numerator: bigint,
  denominator: bigint,
): bigint {
  if (denominator <= BigInt(0)) {
    throw new RangeError("Denominator must be greater than zero.");
  }

  if (numerator < BigInt(0)) {
    throw new RangeError("Numerator cannot be negative.");
  }

  return (numerator + denominator / BigInt(2)) / denominator;
}

/**
 * Calculates one invoice line.
 *
 * Product/material/other line:
 * quantity × unitPriceCents
 *
 * Labor line:
 * laborMinutes × hourlyRateCents ÷ 60
 *
 * Labor is rounded to the nearest cent.
 */
export function computeLineTotal(
  input: InvoiceLineInput,
): bigint {
  if ("laborMinutes" in input) {
    assertNonNegativeInteger(
      input.laborMinutes,
      "laborMinutes",
    );

    assertNonNegativeBigInt(
      input.hourlyRateCents,
      "hourlyRateCents",
    );

    return divideAndRound(
      BigInt(input.laborMinutes) * input.hourlyRateCents,
      BigInt(60),
    );
  }

  assertNonNegativeInteger(
    input.quantity,
    "quantity",
  );

  assertNonNegativeBigInt(
    input.unitPriceCents,
    "unitPriceCents",
  );

  return BigInt(input.quantity) * input.unitPriceCents;
}

/**
 * Calculates the subtotal from invoice lines.
 */
export function computeSubtotal(
  lines: readonly InvoiceLineInput[],
): bigint {
  return lines.reduce(
    (subtotal, line) => subtotal + computeLineTotal(line),
    BigInt(0),
  );
}

/**
 * Calculates tax using basis points.
 *
 * 825 basis points = 8.25%
 * 1000 basis points = 10%
 * 0 basis points = 0%
 *
 * Tax is rounded to the nearest cent.
 */
export function computeTax(
  subtotalCents: bigint,
  taxRateBps: number,
): bigint {
  assertNonNegativeBigInt(
    subtotalCents,
    "subtotalCents",
  );

  assertNonNegativeInteger(
    taxRateBps,
    "taxRateBps",
  );

  return divideAndRound(
    subtotalCents * BigInt(taxRateBps),
    BigInt(10_000),
  );
}

/**
 * Calculates the final invoice total.
 */
export function computeTotal(
  subtotalCents: bigint,
  taxCents: bigint,
): bigint {
  assertNonNegativeBigInt(
    subtotalCents,
    "subtotalCents",
  );

  assertNonNegativeBigInt(
    taxCents,
    "taxCents",
  );

  return subtotalCents + taxCents;
}

/**
 * Converts integer cents into a display-only currency string.
 *
 * This function must never be used for calculations.
 */
export function formatCents(
  cents: bigint,
  currency = "USD",
  locale = "en-US",
): string {
  if (typeof cents !== "bigint") {
    throw new TypeError("cents must be a bigint.");
  }

  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new RangeError("Currency must be a valid 3-letter code.");
  }

  if (
    cents > MAX_SAFE_INTEGER_BIGINT ||
    cents < -MAX_SAFE_INTEGER_BIGINT
  ) {
    throw new RangeError(
      "Amount is too large to format safely.",
    );
  }

  const amount = Number(cents) / 100;

  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}