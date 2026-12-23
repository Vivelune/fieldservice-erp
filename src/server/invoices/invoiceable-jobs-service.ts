
import "server-only";

import { withAuthenticatedTenant } from "@/lib/auth/with-authenticated-tenant";
import { requirePermission } from "@/lib/auth/permissions";

export async function listInvoiceableJobs() {
  return withAuthenticatedTenant(async (tx, context) => {
    requirePermission(context.role, "CREATE_INVOICE");

    return tx.job.findMany({
      where: {
        tenantId: context.tenantId,
        status: "COMPLETED",
        invoice: null,
      },

      select: {
        id: true,
        title: true,
        description: true,
        completionNotes: true,
        startedAt: true,
        completedAt: true,

        customer: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
          },
        },
      },

      orderBy: {
        completedAt: "desc",
      },
    });
  });
}
