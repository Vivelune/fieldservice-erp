import "server-only";

import { randomBytes } from "node:crypto";

export function generateInvoiceNumber(
  date = new Date(),
): string {
  const year = date.getUTCFullYear();

  const month = String(
    date.getUTCMonth() + 1,
  ).padStart(2, "0");

  const day = String(
    date.getUTCDate(),
  ).padStart(2, "0");

  const suffix = randomBytes(4)
    .toString("hex")
    .toUpperCase();

  return `INV-${year}${month}${day}-${suffix}`;
}
