import { describe, expect, it, vi } from "vitest";

import {
  relayInvoiceOutboxEvents,
  type InvoiceOutboxEvent,
} from "../../worker/src/outbox-relay";

const event: InvoiceOutboxEvent = {
  id: "a1000000-0000-4000-8000-000000000001",
  tenantId: "a2000000-0000-4000-8000-000000000001",
  eventType: "invoice.created",
  payload: {
    invoiceId: "a3000000-0000-4000-8000-000000000001",
  },
};

function createDependencies() {
  return {
    enqueue: vi.fn(async () => {}),
    complete: vi.fn(async () => {}),
    fail: vi.fn(async () => {}),
  };
}

describe("invoice outbox relay", () => {
  it("enqueues with the outbox event ID before acknowledging", async () => {
    const dependencies = createDependencies();

    await relayInvoiceOutboxEvents([event], dependencies);

    expect(dependencies.enqueue).toHaveBeenCalledWith({
      outboxEventId: event.id,
      tenantId: event.tenantId,
      invoiceId: "a3000000-0000-4000-8000-000000000001",
    });
    expect(dependencies.complete).toHaveBeenCalledWith(event);
    expect(dependencies.fail).not.toHaveBeenCalled();
    expect(dependencies.enqueue.mock.invocationCallOrder[0]).toBeLessThan(
      dependencies.complete.mock.invocationCallOrder[0],
    );
  });

  it("releases queue failures for retry", async () => {
    const dependencies = createDependencies();
    dependencies.enqueue.mockRejectedValueOnce(
      new Error("Redis unavailable."),
    );

    await relayInvoiceOutboxEvents([event], dependencies);

    expect(dependencies.complete).not.toHaveBeenCalled();
    expect(dependencies.fail).toHaveBeenCalledWith(
      event,
      "Redis unavailable.",
      true,
    );
  });

  it("marks malformed events as permanently failed", async () => {
    const dependencies = createDependencies();
    const invalidEvent = {
      ...event,
      payload: { invoiceId: "not-a-uuid" },
    };

    await relayInvoiceOutboxEvents([invalidEvent], dependencies);

    expect(dependencies.enqueue).not.toHaveBeenCalled();
    expect(dependencies.complete).not.toHaveBeenCalled();
    expect(dependencies.fail).toHaveBeenCalledWith(
      invalidEvent,
      "Outbox event is not a valid invoice PDF request.",
      false,
    );
  });
});
