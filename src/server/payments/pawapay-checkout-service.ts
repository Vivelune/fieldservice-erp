import "server-only";

import { randomUUID } from "node:crypto";

import {
  Prisma,
  type PaymentProvider,
} from "@/generated/prisma/client";

import { requirePermission } from "@/lib/auth/permissions";
import { withAuthenticatedTenant } from "@/lib/auth/with-authenticated-tenant";
import {
  pawapayCheckoutRequestSchema,
  pawapayCheckoutResponseSchema,
  pawapayCheckoutStatusSchema,
} from "@/lib/validations/pawapay";

export class PawaPayConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PawaPayConfigurationError";
  }
}

export class PawaPayCheckoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PawaPayCheckoutError";
  }
}

type InitiatePawaPayCheckoutInput = {
  invoiceId: string;
  countryCode: string;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function getPawaPayConfig() {
  const apiBaseUrl = process.env.PAWAPAY_API_BASE_URL;
  const apiToken = process.env.PAWAPAY_API_TOKEN;
  const returnUrl = process.env.PAWAPAY_RETURN_URL;

  if (!apiBaseUrl || !apiToken || !returnUrl) {
    throw new PawaPayConfigurationError(
      "PawaPay checkout is not configured.",
    );
  }

  let baseUrl: URL;

  try {
    baseUrl = new URL(apiBaseUrl);
  } catch {
    throw new PawaPayConfigurationError(
      "PAWAPAY_API_BASE_URL is invalid.",
    );
  }

  if (baseUrl.protocol !== "https:" && baseUrl.protocol !== "http:") {
    throw new PawaPayConfigurationError(
      "PAWAPAY_API_BASE_URL must use HTTP or HTTPS.",
    );
  }

  baseUrl.pathname = baseUrl.pathname.replace(/\/+$/, "");

  return {
    apiBaseUrl: baseUrl.toString().replace(/\/$/, ""),
    apiToken,
    returnUrl,
  };
}

function formatCentsAsAmount(cents: bigint): string {
  const whole = cents / 100n;
  const fraction = cents % 100n;

  return `${whole}.${fraction.toString().padStart(2, "0")}`;
}

function isUniqueConstraintError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === "P2002";
  }

  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}

async function createPawaPayCheckout(
  input: {
    checkoutId: string;
    returnUrl: string;
    countryCode: string;
    currency: string;
    amount: string;
    clientReferenceId: string;
  },
) {
  const config = getPawaPayConfig();
  const body = pawapayCheckoutRequestSchema.parse({
    checkoutId: input.checkoutId,
    returnUrl: input.returnUrl,
    returnMethod: "INSTANT",
    defaultLanguage: "en",
    countries: [input.countryCode],
    expiresAfter: 15,
    amounts: [
      {
        country: input.countryCode,
        currency: input.currency,
        amount: input.amount,
      },
    ],
    clientReferenceId: input.clientReferenceId,
    reason: {
      en: "Invoice payment",
    },
    metadata: [
      {
        invoiceId: input.clientReferenceId.split(":")[1],
      },
    ],
  });

  const response = await fetch(
    `${config.apiBaseUrl}/v2/checkouts`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      cache: "no-store",
    },
  );

  const responseBody: unknown = await response.json();

  if (!response.ok) {
    throw new PawaPayCheckoutError(
      `PawaPay checkout request failed (${response.status}).`,
    );
  }

  const parsed = pawapayCheckoutResponseSchema.parse(responseBody);

  if (parsed.checkoutId !== input.checkoutId) {
    throw new PawaPayCheckoutError(
      "PawaPay returned a different checkout ID.",
    );
  }

  if (parsed.status === "REJECTED") {
    throw new PawaPayCheckoutError(
      parsed.failureReason?.failureMessage ??
        "PawaPay rejected the checkout.",
    );
  }

  if (parsed.redirectUrl) {
    return {
      redirectUrl: parsed.redirectUrl,
      checkoutCode: parsed.checkoutCode ?? null,
    };
  }

  const statusResponse = await fetch(
    `${config.apiBaseUrl}/v2/checkouts/${input.checkoutId}`,
    {
      headers: {
        Authorization: `Bearer ${config.apiToken}`,
      },
      cache: "no-store",
    },
  );
  const statusBody: unknown = await statusResponse.json();

  if (!statusResponse.ok) {
    throw new PawaPayCheckoutError(
      `PawaPay checkout status request failed (${statusResponse.status}).`,
    );
  }

  const status = pawapayCheckoutStatusSchema.parse(statusBody);

  if (
    status.status !== "FOUND" ||
    status.data?.checkoutId !== input.checkoutId ||
    !status.data?.redirectUrl
  ) {
    throw new PawaPayCheckoutError(
      "PawaPay did not return a checkout redirect URL.",
    );
  }

  return {
    redirectUrl: status.data.redirectUrl,
    checkoutCode: status.data.checkoutCode ?? null,
  };
}

export async function initiatePawaPayCheckout(
  input: InitiatePawaPayCheckoutInput,
) {
  if (
    !UUID_REGEX.test(input.invoiceId) ||
    !/^[A-Z]{3}$/.test(input.countryCode)
  ) {
    throw new PawaPayCheckoutError(
      "A valid invoice ID and country code are required.",
    );
  }

  return withAuthenticatedTenant(async (tx, context) => {
    requirePermission(
      context.role,
      "RECORD_PAYMENT",
      "You do not have permission to initiate payments.",
    );

    const lockedInvoices = await tx.$queryRaw<
      Array<{ id: string }>
    >`
      SELECT id
      FROM invoices
      WHERE tenant_id = ${context.tenantId}::uuid
        AND id = ${input.invoiceId}::uuid
      FOR UPDATE
    `;

    if (lockedInvoices.length !== 1) {
      throw new PawaPayCheckoutError("Invoice not found.");
    }

    const invoice = await tx.invoice.findFirst({
      where: {
        id: input.invoiceId,
        tenantId: context.tenantId,
      },
      select: {
        id: true,
        currency: true,
        status: true,
        totalCents: true,
        payments: {
          where: {
            status: "SUCCEEDED",
          },
          select: {
            amountCents: true,
          },
        },
      },
    });

    if (!invoice) {
      throw new PawaPayCheckoutError("Invoice not found.");
    }

    if (invoice.status === "DRAFT") {
      throw new PawaPayCheckoutError(
        "Issue the invoice before initiating payment.",
      );
    }

    if (invoice.status === "VOID") {
      throw new PawaPayCheckoutError(
        "A void invoice cannot receive payment.",
      );
    }

    if (invoice.status === "PAID") {
      throw new PawaPayCheckoutError(
        "This invoice has already been paid.",
      );
    }

    const paidCents = invoice.payments.reduce(
      (total, payment) => total + payment.amountCents,
      0n,
    );
    const outstandingCents =
      invoice.totalCents > paidCents
        ? invoice.totalCents - paidCents
        : 0n;

    if (outstandingCents <= 0n) {
      throw new PawaPayCheckoutError(
        "This invoice has no outstanding balance.",
      );
    }

    let pendingPayment = await tx.payment.findFirst({
      where: {
        tenantId: context.tenantId,
        invoiceId: invoice.id,
        provider: "PAWAPAY",
        status: "PENDING",
      },
      orderBy: {
        createdAt: "desc",
      },
      select: {
        id: true,
        providerReference: true,
        checkoutUrl: true,
      },
    });

    if (
      pendingPayment &&
      pendingPayment.checkoutUrl
    ) {
      return {
        checkoutId: pendingPayment.providerReference,
        redirectUrl: pendingPayment.checkoutUrl,
        created: false,
      };
    }

    const checkoutId =
      pendingPayment?.providerReference ?? randomUUID();

    if (!pendingPayment) {
      try {
        pendingPayment = await tx.payment.create({
          data: {
            tenantId: context.tenantId,
            invoiceId: invoice.id,
            amountCents: outstandingCents,
            currency: invoice.currency,
            provider: "PAWAPAY" as PaymentProvider,
            providerReference: checkoutId,
            status: "PENDING",
          },
          select: {
            id: true,
            providerReference: true,
            checkoutUrl: true,
          },
        });
      } catch (error) {
        if (isUniqueConstraintError(error)) {
          pendingPayment = await tx.payment.findFirst({
            where: {
              tenantId: context.tenantId,
              invoiceId: invoice.id,
              provider: "PAWAPAY",
              providerReference: checkoutId,
            },
            select: {
              id: true,
              providerReference: true,
              checkoutUrl: true,
            },
          });

          if (!pendingPayment) {
            throw error;
          }
        } else {
          throw error;
        }
      }
    }

    if (!pendingPayment?.providerReference) {
      throw new PawaPayCheckoutError(
        "PawaPay checkout reference is missing.",
      );
    }

    const config = getPawaPayConfig();
    const checkout = await createPawaPayCheckout({
      checkoutId: pendingPayment.providerReference,
      returnUrl: `${config.returnUrl.replace(/\/$/, "")}/${invoice.id}`,
      countryCode: input.countryCode,
      currency: invoice.currency,
      amount: formatCentsAsAmount(outstandingCents),
      clientReferenceId: `${context.tenantId}:${invoice.id}`,
    });

    await tx.payment.update({
      where: {
        id: pendingPayment.id,
      },
      data: {
        checkoutUrl: checkout.redirectUrl,
      },
    });

    return {
      checkoutId: pendingPayment.providerReference,
      redirectUrl: checkout.redirectUrl,
      created: true,
    };
  });
}
