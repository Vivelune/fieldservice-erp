import "server-only";

import { prisma } from "@/lib/db/prisma";
import { withSystemTenant } from "@/lib/tenancy/with-tenant";

export type ClaimedInvoiceOutboxEvent = {
  id: string;
  tenantId: string;
  eventType: string;
  payload: unknown;
  attempts: number;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function claimInvoiceOutboxEvents(
  batchSize = 20,
): Promise<ClaimedInvoiceOutboxEvent[]> {
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 50) {
    throw new RangeError("Outbox batch size must be between 1 and 50.");
  }

  const tenants = await prisma.tenant.findMany({
    select: { id: true },
    orderBy: { id: "asc" },
  });
  const claimed: ClaimedInvoiceOutboxEvent[] = [];

  for (const tenant of tenants) {
    if (claimed.length >= batchSize) {
      break;
    }

    if (!UUID_REGEX.test(tenant.id)) {
      throw new Error("A tenant has an invalid ID in the database.");
    }

    const remaining = batchSize - claimed.length;
    const tenantEvents = await withSystemTenant(
      tenant.id,
      (tx) => tx.$queryRaw<ClaimedInvoiceOutboxEvent[]>`
        WITH candidates AS (
          SELECT id
          FROM outbox_events
          WHERE tenant_id = ${tenant.id}::uuid
            AND event_type IN ('invoice.created', 'invoice.pdf.requested')
            AND available_at <= NOW()
            AND status IN ('PENDING', 'PROCESSING')
          ORDER BY created_at ASC, id ASC
          LIMIT ${remaining}
          FOR UPDATE SKIP LOCKED
        )
        UPDATE outbox_events AS event
        SET
          status = 'PROCESSING',
          attempts = event.attempts + 1,
          available_at = NOW() + INTERVAL '2 minutes',
          last_error = NULL,
          updated_at = NOW()
        FROM candidates
        WHERE event.id = candidates.id
        RETURNING
          event.id,
          event.tenant_id AS "tenantId",
          event.event_type AS "eventType",
          event.payload,
          event.attempts
      `,
    );

    claimed.push(...tenantEvents);
  }

  return claimed;
}

export async function completeInvoiceOutboxEvent(
  tenantId: string,
  eventId: string,
): Promise<boolean> {
  if (!UUID_REGEX.test(tenantId) || !UUID_REGEX.test(eventId)) {
    throw new Error("Invalid tenant or outbox event ID.");
  }

  return withSystemTenant(tenantId, async (tx) => {
    const result = await tx.outboxEvent.updateMany({
      where: {
        id: eventId,
        tenantId,
        status: "PROCESSING",
      },
      data: {
        status: "PROCESSED",
        processedAt: new Date(),
        lastError: null,
      },
    });

    if (result.count === 1) {
      return true;
    }

    const existing = await tx.outboxEvent.findFirst({
      where: {
        id: eventId,
        tenantId,
      },
      select: {
        status: true,
      },
    });

    return existing?.status === "PROCESSED";
  });
}

export async function failInvoiceOutboxEvent(input: {
  tenantId: string;
  eventId: string;
  error: string;
  retryable: boolean;
}): Promise<boolean> {
  if (
    !UUID_REGEX.test(input.tenantId) ||
    !UUID_REGEX.test(input.eventId)
  ) {
    throw new Error("Invalid tenant or outbox event ID.");
  }

  const error = input.error.trim().slice(0, 2000);

  if (!error) {
    throw new Error("An outbox failure reason is required.");
  }

  return withSystemTenant(input.tenantId, async (tx) => {
    const event = await tx.outboxEvent.findFirst({
      where: {
        id: input.eventId,
        tenantId: input.tenantId,
        status: "PROCESSING",
      },
      select: {
        attempts: true,
      },
    });

    if (!event) {
      return false;
    }

    const delayMs = Math.min(
      15 * 60 * 1000,
      5_000 * 2 ** Math.min(event.attempts - 1, 8),
    );

    await tx.outboxEvent.update({
      where: {
        id: input.eventId,
      },
      data: {
        status: input.retryable ? "PENDING" : "FAILED",
        availableAt: input.retryable
          ? new Date(Date.now() + delayMs)
          : new Date(),
        lastError: error,
      },
    });

    return true;
  });
}
