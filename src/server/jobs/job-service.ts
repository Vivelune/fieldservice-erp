
import "server-only";

import { withAuthenticatedTenant } from "@/lib/auth/with-authenticated-tenant";
import { requirePermission } from "@/lib/auth/permissions";
import { jobSchema } from "@/lib/validations/job";

export async function listJobFormOptions() {
  return withAuthenticatedTenant(async (tx, context) => {
    requirePermission(context.role, "CREATE_JOB");

    const [customers, technicians] = await Promise.all([
      tx.customer.findMany({
        where: {
          tenantId: context.tenantId,
        },
        select: {
          id: true,
          name: true,
        },
        orderBy: {
          name: "asc",
        },
      }),

      tx.membership.findMany({
        where: {
          tenantId: context.tenantId,
          role: "TECHNICIAN",
        },
        select: {
          id: true,
          user: {
            select: {
              name: true,
              email: true,
            },
          },
        },
        orderBy: {
          createdAt: "asc",
        },
      }),
    ]);

    return {
      customers,
      technicians: technicians.map((technician) => ({
        id: technician.id,
        name:
          technician.user.name ||
          technician.user.email ||
          "Unnamed technician",
        email: technician.user.email,
      })),
    };
  });
}

export async function createJob(input: unknown) {
  const data = jobSchema.parse(input);

  return withAuthenticatedTenant(async (tx, context) => {
    requirePermission(context.role, "CREATE_JOB");

    // Verify that the selected customer belongs to this tenant.
    const customer = await tx.customer.findFirst({
      where: {
        id: data.customerId,
        tenantId: context.tenantId,
      },
      select: {
        id: true,
      },
    });

    if (!customer) {
      throw new Error("Selected customer was not found.");
    }

    // Verify technician membership before assigning the job.
    if (data.assignedToId) {
      requirePermission(context.role, "ASSIGN_JOB");

      const technician = await tx.membership.findFirst({
        where: {
          id: data.assignedToId,
          tenantId: context.tenantId,
          role: "TECHNICIAN",
        },
        select: {
          id: true,
        },
      });

      if (!technician) {
        throw new Error(
          "Selected technician does not belong to this company.",
        );
      }
    }

    const job = await tx.job.create({
      data: {
        tenantId: context.tenantId,
        customerId: customer.id,
        assignedToId: data.assignedToId ?? null,
        title: data.title,
        description: data.description,
        priority: data.priority,
        scheduledAt: data.scheduledAt ?? null,
      },
    });

    // Record the event in the same transaction as job creation.
    await tx.outboxEvent.create({
      data: {
        tenantId: context.tenantId,
        eventType: "job.created",
        payload: {
          jobId: job.id,
          customerId: job.customerId,
          assignedToId: job.assignedToId,
          title: job.title,
          priority: job.priority,
        },
      },
    });

    return job;
  });
}
