import "server-only";

import { z } from "zod";

import { requirePermission } from "@/lib/auth/permissions";
import { withAuthenticatedTenant } from "@/lib/auth/with-authenticated-tenant";

export async function getJobDetail(jobIdInput: unknown) {
  const jobId = z.string().uuid("Invalid job ID.").parse(jobIdInput);

  return withAuthenticatedTenant(async (tx, context) => {
    const where = {
      id: jobId,
      tenantId: context.tenantId,
    };

    if (context.role === "TECHNICIAN") {
      requirePermission(context.role, "VIEW_ASSIGNED_JOBS");

      const membership = await tx.membership.findFirst({
        where: {
          tenantId: context.tenantId,
          userId: context.userId,
          role: "TECHNICIAN",
        },
        select: {
          id: true,
        },
      });

      if (!membership) {
        return null;
      }

      return tx.job.findFirst({
        where: {
          ...where,
          assignedToId: membership.id,
        },
        include: {
          customer: {
            select: {
              id: true,
              name: true,
              street: true,
              city: true,
              state: true,
              zipCode: true,
              country: true,
              phone: true,
            },
          },
          assignedTo: {
            select: {
              user: {
                select: {
                  name: true,
                  email: true,
                },
              },
            },
          },
        },
      });
    }

    requirePermission(context.role, "VIEW_ALL_JOBS");

    return tx.job.findFirst({
      where,
      include: {
        customer: {
          select: {
            id: true,
            name: true,
            street: true,
            city: true,
            state: true,
            zipCode: true,
            country: true,
            phone: true,
          },
        },
        assignedTo: {
          select: {
            user: {
              select: {
                name: true,
                email: true,
              },
            },
          },
        },
      },
    });
  });
}
