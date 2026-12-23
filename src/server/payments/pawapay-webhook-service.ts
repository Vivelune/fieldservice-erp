import "server-only";

import { withSystemTenant } from "@/lib/tenancy/with-tenant";
import {
  pawapayCheckoutCallbackSchema,
} from "@/lib/validations/pawapay";

import {
  applyPaymentWebhook,
} from "./apply-payment-webhook";
import {
  claimPaymentWebhookEvent,
  markPaymentWebhookProcessed,
} from "./payment-webhook-processing-service";
import {
  registerPaymentWebhookEvent,
} from "./payment-webhook-event-service";

export class PawaPayWebhookError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PawaPayWebhookError";
  }
}

function parseClientReference(
  clientReferenceId: string,
): { tenantId: string; invoiceId: string } {
  const [tenantId, invoiceId] = clientReferenceId.split(":");
  const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  if (
    !tenantId ||
    !invoiceId ||
    !uuid.test(tenantId) ||
    !uuid.test(invoiceId)
  ) {
    throw new PawaPayWebhookError(
      "PawaPay client reference is invalid.",
    );
  }

  return { tenantId, invoiceId };
}

function parseAmountCents(amount: string): bigint {
  const match = amount.match(/^(\d+)(?:\.(\d{1,2}))?$/);

  if (!match) {
    throw new PawaPayWebhookError(
      "PawaPay amount is invalid.",
    );
  }

  const whole = BigInt(match[1]);
  const fraction = BigInt((match[2] ?? "").padEnd(2, "0") || "0");

  return whole * 100n + fraction;
}

export async function applyPawaPayCheckoutWebhook(
  payload: unknown,
) {
  const callback = pawapayCheckoutCallbackSchema.parse(payload);
  const { tenantId, invoiceId } =
    parseClientReference(callback.clientReferenceId);

  return withSystemTenant(tenantId, async (tx) => {
    const lockedInvoices = await tx.$queryRaw<
      Array<{ id: string }>
    >`
      SELECT id
      FROM invoices
      WHERE tenant_id = ${tenantId}::uuid
        AND id = ${invoiceId}::uuid
      FOR UPDATE
    `;

    if (lockedInvoices.length !== 1) {
      throw new PawaPayWebhookError("Invoice not found.");
    }

    const payment = await tx.payment.findFirst({
      where: {
        tenantId,
        invoiceId,
        provider: "PAWAPAY",
        providerReference: callback.checkoutId,
      },
      select: {
        id: true,
        amountCents: true,
        currency: true,
        status: true,
      },
    });

    if (!payment) {
      throw new PawaPayWebhookError(
        "PawaPay payment reference was not found.",
      );
    }

    if (callback.status === "COMPLETED") {
      if (!callback.deposit) {
        throw new PawaPayWebhookError(
          "A completed checkout requires a deposit.",
        );
      }

      if (
        callback.deposit.status !== "COMPLETED"
      ) {
        throw new PawaPayWebhookError(
          "A completed checkout deposit is not completed.",
        );
      }

      const amountCents = parseAmountCents(
        callback.deposit.amount,
      );

      if (amountCents !== payment.amountCents) {
        throw new PawaPayWebhookError(
          "PawaPay amount does not match the pending payment.",
        );
      }

      if (
        callback.deposit.currency !== payment.currency
      ) {
        throw new PawaPayWebhookError(
          "PawaPay currency does not match the pending payment.",
        );
      }
    }

    const providerTransactionId =
      callback.deposit?.providerTransactionId ??
      callback.providerTransactionId ??
      null;
    const paymentStatus =
      callback.status === "COMPLETED"
        ? "SUCCEEDED"
        : "FAILED";
    const providerEventId =
      `${callback.checkoutId}:${callback.status}:${providerTransactionId ?? "none"}`;

    const registered = await registerPaymentWebhookEvent(tx, {
      provider: "PAWAPAY",
      providerEventId,
      eventType: "checkout.callback",
      payload: payload as never,
      tenantId,
    });

    if (registered.event.status === "PROCESSED") {
      return {
        processed: false,
        paymentId: payment.id,
      };
    }

    const claimed = await claimPaymentWebhookEvent(
      tx,
      registered.event.id,
    );

    if (!claimed) {
      return {
        processed: false,
        paymentId: payment.id,
      };
    }

    await applyPaymentWebhook(tx, {
      tenantId,
      eventId: claimed.id,
      webhook: {
        provider: "PAWAPAY",
        providerEventId,
        eventType: "checkout.callback",
        providerReference: callback.checkoutId,
        paymentStatus,
        amountCents:
          callback.status === "COMPLETED"
            ? Number(payment.amountCents)
            : undefined,
        currency:
          callback.status === "COMPLETED"
            ? payment.currency
            : undefined,
      },
    });

    await markPaymentWebhookProcessed(tx, claimed.id);

    return {
      processed: true,
      paymentId: payment.id,
    };
  });
}
