import { describe, expect, it } from "vitest";

import { customerSchema } from "@/lib/validations/customer";
import { jobSchema } from "@/lib/validations/job";

const customerInput = {
  name: "Northstar Services",
  email: "",
  phone: "",
  street: "100 Market Street",
  city: "Austin",
  state: "tx",
  zipCode: "78701",
  country: "United States",
};

describe("customerSchema", () => {
  it("normalizes the state code and blank optional contact details", () => {
    expect(customerSchema.parse(customerInput)).toMatchObject({
      state: "TX",
      email: undefined,
      phone: undefined,
    });
  });

  it("rejects full state names and non-five-digit ZIP codes", () => {
    expect(
      customerSchema.safeParse({
        ...customerInput,
        state: "Texas",
      }).success,
    ).toBe(false);

    expect(
      customerSchema.safeParse({
        ...customerInput,
        zipCode: "7870",
      }).success,
    ).toBe(false);
  });
});

describe("jobSchema", () => {
  it("accepts a valid job and normalizes empty optional fields", () => {
    expect(
      jobSchema.parse({
        customerId: "a3000000-0000-4000-8000-000000000001",
        assignedToId: "",
        title: "Repair air conditioning",
        description: "Inspect and repair the cooling unit.",
        scheduledAt: "",
        priority: "NORMAL",
      }),
    ).toMatchObject({
      assignedToId: undefined,
      scheduledAt: undefined,
      priority: "NORMAL",
    });
  });

  it("rejects invalid customer IDs, priorities, and scheduled times", () => {
    expect(
      jobSchema.safeParse({
        customerId: "not-a-uuid",
        title: "Repair air conditioning",
        description: "Inspect and repair the cooling unit.",
        priority: "NORMAL",
      }).success,
    ).toBe(false);

    expect(
      jobSchema.safeParse({
        customerId: "a3000000-0000-4000-8000-000000000001",
        title: "Repair air conditioning",
        description: "Inspect and repair the cooling unit.",
        scheduledAt: "not-a-date",
        priority: "HIGH",
      }).success,
    ).toBe(false);
  });
});
