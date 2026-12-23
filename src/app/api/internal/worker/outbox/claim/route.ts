import {
  verifyInternalWorkerRequest,
} from "@/lib/auth/verify-internal-worker";
import {
  claimInvoiceOutboxEvents,
} from "@/server/queues/outbox-relay-service";

export async function POST(request: Request) {
  if (!verifyInternalWorkerRequest(request)) {
    return Response.json(
      { error: "Unauthorized worker request." },
      { status: 401 },
    );
  }

  try {
    const events = await claimInvoiceOutboxEvents();

    return Response.json(
      { events },
      {
        headers: {
          "Cache-Control": "private, no-store",
        },
      },
    );
  } catch (error) {
    console.error("Outbox claim failed:", error);

    return Response.json(
      { error: "Unable to claim invoice outbox events." },
      { status: 500 },
    );
  }
}
