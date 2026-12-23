import {
  verifyInternalWorkerRequest,
} from "@/lib/auth/verify-internal-worker";
import {
  failInvoiceOutboxEvent,
} from "@/server/queues/outbox-relay-service";

interface RouteContext {
  params: Promise<{ eventId: string }>;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  { params }: RouteContext,
) {
  if (!verifyInternalWorkerRequest(request)) {
    return Response.json(
      { error: "Unauthorized worker request." },
      { status: 401 },
    );
  }

  const tenantId = request.headers.get("x-tenant-id") ?? "";
  const { eventId } = await params;

  if (!UUID_REGEX.test(tenantId) || !UUID_REGEX.test(eventId)) {
    return Response.json(
      { error: "Valid tenant and event IDs are required." },
      { status: 400 },
    );
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("error" in body) ||
    typeof body.error !== "string" ||
    !("retryable" in body) ||
    typeof body.retryable !== "boolean"
  ) {
    return Response.json(
      { error: "A failure reason and retryable flag are required." },
      { status: 400 },
    );
  }

  try {
    const updated = await failInvoiceOutboxEvent({
      tenantId,
      eventId,
      error: body.error,
      retryable: body.retryable,
    });

    return Response.json({ updated });
  } catch (error) {
    console.error("Outbox failure update failed:", error);

    return Response.json(
      { error: "Unable to update failed invoice outbox event." },
      { status: 500 },
    );
  }
}
