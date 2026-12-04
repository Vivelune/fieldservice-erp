import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const tx = {
    customer: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    membership: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
    job: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
    },
    outboxEvent: {
      create: vi.fn(),
    },
  };

  const context = {
    userId: "a2000000-0000-4000-8000-000000000001",
    tenantId: "a1000000-0000-4000-8000-000000000001",
    role: "OWNER" as "OWNER" | "TECHNICIAN",
  };

  return {
    tx,
    context,
    withAuthenticatedTenant: vi.fn(
      async (
        callback: (
          transaction: typeof tx,
          sessionContext: typeof context,
        ) => Promise<unknown>,
      ) => callback(tx, context),
    ),
  };
});

vi.mock("@/lib/auth/with-authenticated-tenant", () => ({
  withAuthenticatedTenant: mocks.withAuthenticatedTenant,
}));

import { PermissionDeniedError } from "@/lib/auth/permissions";
import {
  createCustomer,
  listCustomers,
  updateCustomer,
} from "@/server/customers/customer-service";
import {
  createJob,
} from "@/server/jobs/job-service";
import { listJobs } from "@/server/jobs/job-list-service";
import { transitionJobStatus } from "@/server/jobs/job-transition-service";

const CUSTOMER_ID = "a3000000-0000-4000-8000-000000000001";
const OTHER_CUSTOMER_ID = "b3000000-0000-4000-8000-000000000001";
const TECHNICIAN_MEMBERSHIP_ID = "a5000000-0000-4000-8000-000000000001";
const OTHER_TECHNICIAN_MEMBERSHIP_ID = "b5000000-0000-4000-8000-000000000001";
const JOB_ID = "a6000000-0000-4000-8000-000000000001";

const customerInput = {
  name: "Northstar Services",
  email: "service@example.test",
  phone: "+12025550101",
  street: "100 Market Street",
  city: "Austin",
  state: "tx",
  zipCode: "78701",
  country: "United States",
};

const customer = {
  id: CUSTOMER_ID,
  tenantId: mocks.context.tenantId,
  ...customerInput,
  state: "TX",
};

const job = {
  id: JOB_ID,
  tenantId: mocks.context.tenantId,
  customerId: CUSTOMER_ID,
  assignedToId: TECHNICIAN_MEMBERSHIP_ID,
  title: "Repair air conditioning",
  description: "Inspect and repair the cooling unit.",
  priority: "NORMAL",
  status: "IN_PROGRESS",
  scheduledAt: null,
  startedAt: new Date("2026-12-01T10:00:00.000Z"),
  completedAt: null,
  cancelledAt: null,
  createdAt: new Date("2026-12-01T09:00:00.000Z"),
  updatedAt: new Date("2026-12-01T10:00:00.000Z"),
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.context.role = "OWNER";

  mocks.tx.customer.findMany.mockResolvedValue([customer]);
  mocks.tx.customer.findFirst.mockResolvedValue(customer);
  mocks.tx.customer.create.mockResolvedValue(customer);
  mocks.tx.customer.update.mockResolvedValue(customer);
  mocks.tx.membership.findMany.mockResolvedValue([]);
  mocks.tx.membership.findFirst.mockResolvedValue({
    id: TECHNICIAN_MEMBERSHIP_ID,
  });
  mocks.tx.job.findMany.mockResolvedValue([job]);
  mocks.tx.job.findFirst.mockResolvedValue(job);
  mocks.tx.job.create.mockResolvedValue(job);
  mocks.tx.job.updateMany.mockResolvedValue({ count: 1 });
  mocks.tx.outboxEvent.create.mockResolvedValue({});
});

describe("customer services", () => {
  it("lists only customers in the authenticated tenant", async () => {
    await expect(listCustomers()).resolves.toEqual([customer]);

    expect(mocks.tx.customer.findMany).toHaveBeenCalledWith({
      where: { tenantId: mocks.context.tenantId },
      orderBy: { createdAt: "desc" },
    });
  });

  it("validates, creates, and writes customer.created in the transaction", async () => {
    await createCustomer(customerInput);

    expect(mocks.tx.customer.create).toHaveBeenCalledWith({
      data: {
        tenantId: mocks.context.tenantId,
        ...customerInput,
        state: "TX",
      },
    });
    expect(mocks.tx.outboxEvent.create).toHaveBeenCalledWith({
      data: {
        tenantId: mocks.context.tenantId,
        eventType: "customer.created",
        payload: {
          customerId: CUSTOMER_ID,
          customerName: customer.name,
        },
      },
    });
  });

  it("rejects invalid customer data before opening a tenant operation", async () => {
    await expect(
      createCustomer({ ...customerInput, zipCode: "bad" }),
    ).rejects.toThrow();

    expect(mocks.withAuthenticatedTenant).not.toHaveBeenCalled();
  });

  it("scopes edits to the tenant and writes customer.updated", async () => {
    await updateCustomer({
      id: CUSTOMER_ID,
      ...customerInput,
      name: "Northstar Property Group",
    });

    expect(mocks.tx.customer.findFirst).toHaveBeenCalledWith({
      where: {
        id: CUSTOMER_ID,
        tenantId: mocks.context.tenantId,
      },
    });
    expect(mocks.tx.customer.update).toHaveBeenCalledWith({
      where: { id: CUSTOMER_ID },
      data: {
        ...customerInput,
        name: "Northstar Property Group",
        state: "TX",
      },
    });
    expect(mocks.tx.outboxEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          eventType: "customer.updated",
        }),
      }),
    );
  });

  it("does not edit a customer outside the authenticated tenant", async () => {
    mocks.tx.customer.findFirst.mockResolvedValue(null);

    await expect(
      updateCustomer({
        id: OTHER_CUSTOMER_ID,
        ...customerInput,
      }),
    ).rejects.toThrow("Customer not found.");

    expect(mocks.tx.customer.update).not.toHaveBeenCalled();
    expect(mocks.tx.outboxEvent.create).not.toHaveBeenCalled();
  });

  it("prevents technicians from viewing or creating customers", async () => {
    mocks.context.role = "TECHNICIAN";

    await expect(listCustomers()).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
    await expect(createCustomer(customerInput)).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );

    expect(mocks.tx.customer.findMany).not.toHaveBeenCalled();
    expect(mocks.tx.customer.create).not.toHaveBeenCalled();
  });
});

describe("job services", () => {
  it("creates a job only after verifying its tenant customer and technician", async () => {
    await createJob({
      customerId: CUSTOMER_ID,
      assignedToId: TECHNICIAN_MEMBERSHIP_ID,
      title: job.title,
      description: job.description,
      scheduledAt: "",
      priority: "NORMAL",
    });

    expect(mocks.tx.customer.findFirst).toHaveBeenCalledWith({
      where: {
        id: CUSTOMER_ID,
        tenantId: mocks.context.tenantId,
      },
      select: { id: true },
    });
    expect(mocks.tx.membership.findFirst).toHaveBeenCalledWith({
      where: {
        id: TECHNICIAN_MEMBERSHIP_ID,
        tenantId: mocks.context.tenantId,
        role: "TECHNICIAN",
      },
      select: { id: true },
    });
    expect(mocks.tx.job.create).toHaveBeenCalled();
    expect(mocks.tx.outboxEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          eventType: "job.created",
        }),
      }),
    );
  });

  it("prevents technicians from creating jobs", async () => {
    mocks.context.role = "TECHNICIAN";

    await expect(
      createJob({
        customerId: CUSTOMER_ID,
        title: job.title,
        description: job.description,
        priority: "NORMAL",
      }),
    ).rejects.toBeInstanceOf(PermissionDeniedError);

    expect(mocks.tx.job.create).not.toHaveBeenCalled();
    expect(mocks.tx.outboxEvent.create).not.toHaveBeenCalled();
  });

  it("limits technician job queries to their own membership", async () => {
    mocks.context.role = "TECHNICIAN";

    await listJobs({
      technicianId: OTHER_TECHNICIAN_MEMBERSHIP_ID,
    });

    expect(mocks.tx.job.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: mocks.context.tenantId,
          assignedToId: TECHNICIAN_MEMBERSHIP_ID,
        }),
      }),
    );
  });

  it("writes job.completed only after a legal, current-state transition", async () => {
    mocks.context.role = "TECHNICIAN";
    const completedJob = {
      ...job,
      status: "COMPLETED",
      completedAt: new Date("2026-12-01T11:00:00.000Z"),
    };
    mocks.tx.job.findFirst
      .mockResolvedValueOnce(job)
      .mockResolvedValueOnce(completedJob);

    await transitionJobStatus({
      jobId: JOB_ID,
      to: "COMPLETED",
    });

    expect(mocks.tx.job.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: JOB_ID,
          tenantId: mocks.context.tenantId,
          status: "IN_PROGRESS",
        },
        data: expect.objectContaining({
          status: "COMPLETED",
        }),
      }),
    );
    expect(mocks.tx.outboxEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          eventType: "job.completed",
        }),
      }),
    );
  });

  it("prevents technicians from transitioning another technician's job", async () => {
    mocks.context.role = "TECHNICIAN";
    mocks.tx.job.findFirst.mockResolvedValue({
      ...job,
      assignedToId: OTHER_TECHNICIAN_MEMBERSHIP_ID,
    });

    await expect(
      transitionJobStatus({
        jobId: JOB_ID,
        to: "COMPLETED",
      }),
    ).rejects.toThrow("You can only update jobs assigned to you.");

    expect(mocks.tx.job.updateMany).not.toHaveBeenCalled();
    expect(mocks.tx.outboxEvent.create).not.toHaveBeenCalled();
  });

  it("rejects illegal transitions without updating or emitting events", async () => {
    mocks.tx.job.findFirst.mockResolvedValue({
      ...job,
      assignedToId: null,
      status: "SCHEDULED",
    });

    await expect(
      transitionJobStatus({
        jobId: JOB_ID,
        to: "COMPLETED",
      }),
    ).rejects.toThrow("Invalid job transition");

    expect(mocks.tx.job.updateMany).not.toHaveBeenCalled();
    expect(mocks.tx.outboxEvent.create).not.toHaveBeenCalled();
  });

  it("does not write an event if the job changed concurrently", async () => {
    mocks.tx.job.findFirst.mockResolvedValue({
      ...job,
      assignedToId: null,
      status: "SCHEDULED",
    });
    mocks.tx.job.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      transitionJobStatus({
        jobId: JOB_ID,
        to: "IN_PROGRESS",
      }),
    ).rejects.toThrow("This job changed while you were updating it.");

    expect(mocks.tx.outboxEvent.create).not.toHaveBeenCalled();
  });
});
