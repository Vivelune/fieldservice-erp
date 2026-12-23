import {
  pawapayCheckoutCallbackSchema,
} from "@/lib/validations/pawapay";
import {
  PawaPaySignatureError,
  verifyPawaPayCallbackSignature,
} from "@/server/payments/pawapay-signature";
import {
  applyPawaPayCheckoutWebhook,
  PawaPayWebhookError,
} from "@/server/payments/pawapay-webhook-service";

export async function POST(request: Request) {
  const callbackUrl = process.env.PAWAPAY_CALLBACK_URL;

  if (!callbackUrl) {
    console.error("PAWAPAY_CALLBACK_URL is not configured.");
    return Response.json(
      { error: "PawaPay callback is not configured." },
      { status: 500 },
    );
  }

  let rawBody: Buffer;

  try {
    rawBody = Buffer.from(await request.arrayBuffer());
  } catch {
    return Response.json(
      { error: "Invalid callback body." },
      { status: 400 },
    );
  }

  const valid = await verifyPawaPayCallbackSignature({
    method: "POST",
    callbackUrl,
    headers: request.headers,
    rawBody,
  });

  if (!valid) {
    return Response.json(
      { error: "Invalid PawaPay callback signature." },
      { status: 401 },
    );
  }

  let payload: unknown;

  try {
    payload = JSON.parse(rawBody.toString("utf8"));
  } catch {
    return Response.json(
      { error: "Invalid callback JSON." },
      { status: 400 },
    );
  }

  try {
    pawapayCheckoutCallbackSchema.parse(payload);
    await applyPawaPayCheckoutWebhook(payload);

    return Response.json(
      { received: true },
      { status: 200 },
    );
  } catch (error) {
    if (
      error instanceof ZodError ||
      error instanceof PawaPayWebhookError ||
      error instanceof PawaPaySignatureError
    ) {
      return Response.json(
        { error: error.message },
        { status: 400 },
      );
    }

    console.error("PawaPay callback processing failed:", error);

    return Response.json(
      { error: "Unable to process PawaPay callback." },
      { status: 500 },
    );
  }
}
import { ZodError } from "zod";

