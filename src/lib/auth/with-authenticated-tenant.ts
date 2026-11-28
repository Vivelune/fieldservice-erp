import "server-only";

import {
  getSessionContext,
  type SessionContext,
} from "@/lib/auth/session-context";

import type { TenantTransaction } from "@/lib/tenancy/with-tenant";
import { withTenant } from "@/lib/tenancy/with-tenant";

export class AuthenticationRequiredError extends Error {
  constructor(message = "You must be signed in to continue.") {
    super(message);
    this.name = "AuthenticationRequiredError";
  }
}

export class ActiveTenantRequiredError extends Error {
  constructor(message = "You must select a company to continue.") {
    super(message);
    this.name = "ActiveTenantRequiredError";
  }
}

export async function withAuthenticatedTenant<T>(
  callback: (
    tx: TenantTransaction,
    context: SessionContext,
  ) => Promise<T>,
): Promise<T> {
  const context = await getSessionContext();

  if (!context) {
    throw new AuthenticationRequiredError(
      "You must be signed in and belong to an active company.",
    );
  }

  return withTenant(
    context.userId,
    context.tenantId,
    (tx) => callback(tx, context),
  );
}