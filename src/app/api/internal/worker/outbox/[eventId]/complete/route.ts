import {
  verifyInternalWorkerRequest,
} from "@/lib/auth/verify-internal-worker";
import {
  completeInvoiceOutboxEvent,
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

  try {
    const completed = await completeInvoiceOutboxEvent(
      tenantId,
      eventId,
    );

    if (!completed) {
      return Response.json(
        { error: "Outbox event is not currently claimed." },
        { status: 409 },
      );
    }

    return Response.json({
      completed,
    });
  } catch (error) {
    console.error("Outbox completion failed:", error);

    return Response.json(
      { error: "Unable to complete invoice outbox event." },
      { status: 500 },
    );
  }
}
