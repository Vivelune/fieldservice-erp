import "server-only";

import { timingSafeEqual } from "node:crypto";

export function verifyInternalWorkerRequest(
  request: Request,
): boolean {
  const configuredSecret = process.env.INTERNAL_WORKER_SECRET;

  if (!configuredSecret) {
    console.error(
      "INTERNAL_WORKER_SECRET environment variable is missing.",
    );

    return false;
  }

  const authorization = request.headers.get("authorization");

  if (!authorization?.startsWith("Bearer ")) {
    return false;
  }

  const suppliedSecret = authorization.slice(7);

  if (!suppliedSecret) {
    return false;
  }

  const expectedBuffer = Buffer.from(configuredSecret, "utf8");
  const suppliedBuffer = Buffer.from(suppliedSecret, "utf8");

  if (expectedBuffer.length !== suppliedBuffer.length) {
    return false;
  }

  return timingSafeEqual(expectedBuffer, suppliedBuffer);
}