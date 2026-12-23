export interface InvoiceOutboxEvent {
  id: string;
  tenantId: string;
  eventType: string;
  payload: unknown;
}

export interface InvoicePdfQueueMessage {
  outboxEventId: string;
  tenantId: string;
  invoiceId: string;
}

export interface OutboxRelayDependencies {
  enqueue(message: InvoicePdfQueueMessage): Promise<void>;
  complete(event: InvoiceOutboxEvent): Promise<void>;
  fail(
    event: InvoiceOutboxEvent,
    error: string,
    retryable: boolean,
  ): Promise<void>;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function getInvoiceId(payload: unknown): string | null {
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("invoiceId" in payload) ||
    typeof payload.invoiceId !== "string" ||
    !UUID_REGEX.test(payload.invoiceId)
  ) {
    return null;
  }

  return payload.invoiceId;
}

export async function relayInvoiceOutboxEvents(
  events: readonly InvoiceOutboxEvent[],
  dependencies: OutboxRelayDependencies,
): Promise<void> {
  for (const event of events) {
    const invoiceId = getInvoiceId(event.payload);

    if (
      !UUID_REGEX.test(event.id) ||
      !UUID_REGEX.test(event.tenantId) ||
      !invoiceId ||
      !["invoice.created", "invoice.pdf.requested"].includes(
        event.eventType,
      )
    ) {
      await dependencies.fail(
        event,
        "Outbox event is not a valid invoice PDF request.",
        false,
      );
      continue;
    }

    try {
      await dependencies.enqueue({
        outboxEventId: event.id,
        tenantId: event.tenantId,
        invoiceId,
      });

      await dependencies.complete(event);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Unknown outbox dispatch failure.";

      await dependencies.fail(event, message, true);
    }
  }
}
