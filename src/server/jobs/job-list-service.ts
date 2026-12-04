
import "server-only";

import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";

import { withAuthenticatedTenant } from "@/lib/auth/with-authenticated-tenant";
import { requirePermission } from "@/lib/auth/permissions";

const jobFiltersSchema = z.object({
  status: z.enum([
    "SCHEDULED",
    "IN_PROGRESS",
    "COMPLETED",
    "CANCELLED",
  ]).optional(),

  technicianId: z.string().uuid("Invalid technician ID.").optional(),
});

export type JobFilters = z.input<typeof jobFiltersSchema>;

export async function listJobs(input: unknown = {}) {
  const filters = jobFiltersSchema.parse(input);

  return withAuthenticatedTenant(async (tx, context) => {
    const where: Prisma.JobWhereInput = {
      tenantId: context.tenantId,
    };

    if (filters.status) {
      where.status = filters.status;
    }

    if (context.role === "TECHNICIAN") {
      requirePermission(context.role, "VIEW_ASSIGNED_JOBS");

      // assignedToId stores a Membership ID, not a User ID.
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
        return [];
      }

      // Never trust a technician ID supplied by the browser.
      where.assignedToId = membership.id;
    } else {
      requirePermission(context.role, "VIEW_ALL_JOBS");

      if (filters.technicianId) {
        const technician = await tx.membership.findFirst({
          where: {
            id: filters.technicianId,
            tenantId: context.tenantId,
            role: "TECHNICIAN",
          },
          select: {
            id: true,
          },
        });

        if (!technician) {
          throw new Error("Selected technician was not found.");
        }

        where.assignedToId = technician.id;
      }
    }

    return tx.job.findMany({
      where,
      include: {
        customer: {
          select: {
            id: true,
            name: true,
          },
        },
        assignedTo: {
          select: {
            id: true,
            user: {
              select: {
                name: true,
                email: true,
              },
            },
          },
        },
      },
      orderBy: [
        {
          scheduledAt: "asc",
        },
        {
          createdAt: "desc",
        },
      ],
    });
  });
}
