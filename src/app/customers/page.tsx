
export const instant = false;

import { redirect } from "next/navigation";

import { can } from "@/lib/auth/permissions";
import { getSessionContext } from "@/lib/auth/session-context";
import CustomerManagement from "./customer-management";
import { listCustomers } from "@/server/customers/customer-service";

export default async function CustomersPage() {
  const context = await getSessionContext();

  if (!context) {
    redirect("/sign-in");
  }

  if (!can(context.role, "VIEW_CUSTOMERS")) {
    redirect("/jobs");
  }

  const customers = await listCustomers();

  const initialCustomers = customers.map((customer) => ({
    id: customer.id,
    name: customer.name,
    email: customer.email,
    phone: customer.phone,
    street: customer.street,
    city: customer.city,
    state: customer.state,
    zipCode: customer.zipCode,
    country: customer.country,
    createdAt: customer.createdAt.toISOString(),
  }));

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 p-4 md:p-8">
      <CustomerManagement initialCustomers={initialCustomers} />
    </main>
  );
}
