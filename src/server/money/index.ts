/**
 * Financial calculation utilities.
 *
 * All monetary values are represented as integer minor units.
 * For USD, EUR and SLE, this means cents.
 *
 * Never use floating-point currency values for stored totals.
 */

export type MoneyLineItem = {
  quantity: number;
  unitPriceCents: number;
};

export type ProductLineInput = {
  quantity: number;
  unitPriceCents: bigint;
};

export type LaborLineInput = {
  laborMinutes: number;
  hourlyRateCents: bigint;
};

export type InvoiceLineInput = ProductLineInput | LaborLineInput;

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);
const TAX_DENOMINATOR = BigInt(10_000);

function assertNonNegativeSafeInteger(
  value: number,
  name: string,
): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(
      `${name} must be a non-negative safe integer.`,
    );
  }
}

function assertNonNegativeBigInt(
  value: bigint,
  name: string,
): void {
  if (typeof value !== "bigint" || value < BigInt(0)) {
    throw new RangeError(`${name} must be a non-negative bigint.`);
  }
}

function decimalToFraction(value: number): {
  numerator: bigint;
  denominator: bigint;
} {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(
      "Quantity must be a finite non-negative number.",
    );
  }

  const decimal = value.toString().toLowerCase();
  const match = decimal.match(
    /^(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/,
  );

  if (!match) {
    throw new RangeError("Invalid decimal quantity.");
  }

  const whole = match[1];
  const fraction = match[2] ?? "";
  const exponent = Number(match[3] ?? 0);
  const digits = BigInt(`${whole}${fraction}`);
  const scale = fraction.length - exponent;

  if (scale <= 0) {
    return {
      numerator: digits * BigInt(10) ** BigInt(-scale),
      denominator: BigInt(1),
    };
  }

  return {
    numerator: digits,
    denominator: BigInt(10) ** BigInt(scale),
  };
}

function divideAndRound(
  numerator: bigint,
  denominator: bigint,
): bigint {
  if (denominator <= BigInt(0)) {
    throw new RangeError("Denominator must be positive.");
  }

  const quotient = numerator / denominator;
  const remainder = numerator % denominator;

  return remainder * BigInt(2) >= denominator
    ? quotient + BigInt(1)
    : quotient;
}

function toSafeInteger(value: bigint, name: string): number {
  if (value < BigInt(0) || value > MAX_SAFE_BIGINT) {
    throw new RangeError(`${name} exceeds the safe integer limit.`);
  }

  return Number(value);
}

function computeBigIntLineTotal(input: InvoiceLineInput): bigint {
  if ("laborMinutes" in input) {
    assertNonNegativeSafeInteger(input.laborMinutes, "Labor minutes");
    assertNonNegativeBigInt(input.hourlyRateCents, "Hourly rate");

    return divideAndRound(
      BigInt(input.laborMinutes) * input.hourlyRateCents,
      BigInt(60),
    );
  }

  assertNonNegativeSafeInteger(input.quantity, "Quantity");
  assertNonNegativeBigInt(input.unitPriceCents, "Unit price");

  return BigInt(input.quantity) * input.unitPriceCents;
}

export function computeLineTotal(input: InvoiceLineInput): bigint;
export function computeLineTotal(
  quantity: number,
  unitPriceCents: number,
): number;
export function computeLineTotal(
  inputOrQuantity: InvoiceLineInput | number,
  unitPriceCents?: number,
): bigint | number {
  if (typeof inputOrQuantity !== "number") {
    return computeBigIntLineTotal(inputOrQuantity);
  }

  if (unitPriceCents === undefined) {
    throw new TypeError("Unit price is required.");
  }

  assertNonNegativeSafeInteger(unitPriceCents, "Unit price");
  const fraction = decimalToFraction(inputOrQuantity);

  return toSafeInteger(
    divideAndRound(
      fraction.numerator * BigInt(unitPriceCents),
      fraction.denominator,
    ),
    "Line total",
  );
}

export function computeSubtotal(
  lines: readonly InvoiceLineInput[],
): bigint;
export function computeSubtotal(lineTotals: readonly number[]): number;
export function computeSubtotal(
  lines: readonly InvoiceLineInput[] | readonly number[],
): bigint | number {
  if (lines.length === 0 || typeof lines[0] !== "number") {
    return (lines as readonly InvoiceLineInput[]).reduce(
      (subtotal, line) => subtotal + computeBigIntLineTotal(line),
      BigInt(0),
    );
  }

  let subtotal = 0;

  for (const lineTotal of lines as readonly number[]) {
    assertNonNegativeSafeInteger(lineTotal, "Line total");

    if (subtotal > Number.MAX_SAFE_INTEGER - lineTotal) {
      throw new RangeError("Subtotal exceeds the safe integer limit.");
    }

    subtotal += lineTotal;
  }

  return subtotal;
}

export function computeTax(
  subtotalCents: bigint,
  taxRateBasisPoints: number,
): bigint;
export function computeTax(
  subtotalCents: number,
  taxRateBasisPoints: number,
): number;
export function computeTax(
  subtotalCents: bigint | number,
  taxRateBasisPoints: number,
): bigint | number {
  assertNonNegativeSafeInteger(taxRateBasisPoints, "Tax rate");

  if (typeof subtotalCents === "bigint") {
    assertNonNegativeBigInt(subtotalCents, "Subtotal");
    return divideAndRound(
      subtotalCents * BigInt(taxRateBasisPoints),
      TAX_DENOMINATOR,
    );
  }

  assertNonNegativeSafeInteger(subtotalCents, "Subtotal");
  return toSafeInteger(
    divideAndRound(
      BigInt(subtotalCents) * BigInt(taxRateBasisPoints),
      TAX_DENOMINATOR,
    ),
    "Tax",
  );
}

export function computeTotal(
  subtotalCents: bigint,
  taxCents: bigint,
): bigint;
export function computeTotal(
  subtotalCents: number,
  taxCents: number,
): number;
export function computeTotal(
  subtotalCents: bigint | number,
  taxCents: bigint | number,
): bigint | number {
  if (
    typeof subtotalCents === "bigint" &&
    typeof taxCents === "bigint"
  ) {
    assertNonNegativeBigInt(subtotalCents, "Subtotal");
    assertNonNegativeBigInt(taxCents, "Tax");
    return subtotalCents + taxCents;
  }

  if (
    typeof subtotalCents !== "number" ||
    typeof taxCents !== "number"
  ) {
    throw new TypeError("Subtotal and tax must use the same numeric type.");
  }

  assertNonNegativeSafeInteger(subtotalCents, "Subtotal");
  assertNonNegativeSafeInteger(taxCents, "Tax");

  if (subtotalCents > Number.MAX_SAFE_INTEGER - taxCents) {
    throw new RangeError("Invoice total exceeds the safe integer limit.");
  }

  return subtotalCents + taxCents;
}

export function formatCents(
  amountCents: bigint,
  currency?: string,
  locale?: string,
): string;
export function formatCents(
  amountCents: number,
  currency?: string,
  locale?: string,
): string;
export function formatCents(
  amountCents: bigint | number,
  currency = "USD",
  locale = "en-US",
): string {
  if (typeof amountCents === "bigint") {
    const negative = amountCents < BigInt(0);
    const absolute = negative ? -amountCents : amountCents;
    const whole = absolute / BigInt(100);
    const fraction = absolute % BigInt(100);
    const wholeFormatter = new Intl.NumberFormat(locale, {
      maximumFractionDigits: 0,
    });
    const fractionFormatter = new Intl.NumberFormat(locale, {
      maximumFractionDigits: 0,
      minimumIntegerDigits: 2,
      useGrouping: false,
    });
    const currencyParts = new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).formatToParts(negative ? -0 : 0);

    let replacedNumber = false;

    return currencyParts
      .map((part) => {
        if (part.type === "integer") {
          if (replacedNumber) {
            return "";
          }

          replacedNumber = true;
          return wholeFormatter.format(whole);
        }

        if (part.type === "group") {
          return "";
        }

        if (part.type === "fraction") {
          return fractionFormatter.format(fraction);
        }

        return part.value;
      })
      .join("");
  }

  if (!Number.isSafeInteger(amountCents)) {
    throw new RangeError("Amount must be a safe integer.");
  }

  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
  }).format(amountCents / 100);
}
