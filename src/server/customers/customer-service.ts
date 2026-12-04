
import "server-only";

import { withAuthenticatedTenant } from "@/lib/auth/with-authenticated-tenant";
import { requirePermission } from "@/lib/auth/permissions";
import {
  customerSchema,
  updateCustomerSchema,
} from "@/lib/validations/customer";

export async function listCustomers() {
  return withAuthenticatedTenant(async (tx, context) => {
    requirePermission(context.role, "VIEW_CUSTOMERS");

    return tx.customer.findMany({
      where: {
        tenantId: context.tenantId,
      },
      orderBy: {
        createdAt: "desc",
      },
    });
  });
}

export async function createCustomer(input: unknown) {
  const data = customerSchema.parse(input);

  return withAuthenticatedTenant(async (tx, context) => {
    requirePermission(context.role, "CREATE_CUSTOMER");

    const customer = await tx.customer.create({
      data: {
        tenantId: context.tenantId,
        ...data,
      },
    });

    await tx.outboxEvent.create({
      data: {
        tenantId: context.tenantId,
        eventType: "customer.created",
        payload: {
          customerId: customer.id,
          customerName: customer.name,
        },
      },
    });

    return customer;
  });
}

export async function updateCustomer(input: unknown) {
  const parsed = updateCustomerSchema.parse(input);
  const { id, ...data } = parsed;

  return withAuthenticatedTenant(async (tx, context) => {
    requirePermission(context.role, "UPDATE_CUSTOMER");

    const existingCustomer = await tx.customer.findFirst({
      where: {
        id,
        tenantId: context.tenantId,
      },
    });

    if (!existingCustomer) {
      throw new Error("Customer not found.");
    }

    const customer = await tx.customer.update({
      where: {
        id,
      },
      data,
    });

    await tx.outboxEvent.create({
      data: {
        tenantId: context.tenantId,
        eventType: "customer.updated",
        payload: {
          customerId: customer.id,
          customerName: customer.name,
        },
      },
    });

    return customer;
  });
}
