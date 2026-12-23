import {
  verifyInternalWorkerRequest,
} from "@/lib/auth/verify-internal-worker";
import {
  withSystemTenant,
} from "@/lib/tenancy/with-tenant";

interface RouteContext {
  params: Promise<{ invoiceId: string }>;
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
  const { invoiceId } = await params;

  if (!UUID_REGEX.test(tenantId) || !UUID_REGEX.test(invoiceId)) {
    return Response.json(
      { error: "Valid tenant and invoice IDs are required." },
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
    !body.error.trim()
  ) {
    return Response.json(
      { error: "A PDF generation error is required." },
      { status: 400 },
    );
  }

  try {
    const result = await withSystemTenant(tenantId, async (tx) => {
      const invoice = await tx.invoice.findFirst({
        where: {
          id: invoiceId,
          tenantId,
        },
        select: {
          id: true,
        },
      });

      if (!invoice) {
        return "NOT_FOUND" as const;
      }

      await tx.invoice.update({
        where: { id: invoice.id },
        data: { pdfStatus: "FAILED" },
      });

      return "FAILED" as const;
    });

    if (result === "NOT_FOUND") {
      return Response.json(
        { error: "Invoice not found." },
        { status: 404 },
      );
    }

    console.error(
      `Invoice PDF generation failed for ${invoiceId}:`,
      body.error.slice(0, 1000),
    );

    return Response.json({
      invoiceId,
      pdfStatus: "FAILED",
    });
  } catch (error) {
    console.error("Invoice PDF failure update failed:", error);

    return Response.json(
      { error: "Unable to update invoice PDF status." },
      { status: 500 },
    );
  }
}
