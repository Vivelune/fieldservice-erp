import "server-only";

import { cookies, headers } from "next/headers";

import { auth } from "@/lib/auth/auth";
import {
  TenantAccessDeniedError,
  withTenant,
} from "@/lib/tenancy/with-tenant";

export type SessionContext = {
  userId: string;
  tenantId: string;
  role: "OWNER" | "TECHNICIAN";
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function getSessionContext(): Promise<SessionContext | null> {
  // 1. Retrieve the authenticated Better Auth session.
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user?.id) {
    return null;
  }

  // 2. Read the active tenant from the HTTP-only cookie.
  const cookieStore = await cookies();
  const tenantId = cookieStore.get("active_tenant_id")?.value;

  if (!tenantId || !UUID_REGEX.test(tenantId)) {
    return null;
  }

  try {
    // 3. Verify membership inside the tenant's RLS context.
    return await withTenant(
      session.user.id,
      tenantId,
      async (tx) => {
        const membership = await tx.membership.findFirst({
          where: {
            tenantId,
            userId: session.user.id,
          },
          select: {
            role: true,
          },
        });

        if (!membership) {
          cookieStore.delete("active_tenant_id");
          return null;
        }

        // 4. Return verified server-side identity and permissions context.
        return {
          userId: session.user.id,
          tenantId,
          role: membership.role,
        };
      },
    );
  } catch (error) {
    if (error instanceof TenantAccessDeniedError) {
      return null;
    }

    throw error;
  }
}