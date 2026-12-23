import "server-only";

import { Queue } from "bullmq";
import type { JobsOptions } from "bullmq";

const QUEUE_NAME = "generate-invoice-pdf";

export interface GenerateInvoicePdfJob {
  tenantId: string;
  invoiceId: string;
}

let invoicePdfQueue: Queue<GenerateInvoicePdfJob> | null = null;

function getRedisConnection() {
  const redisUrl = process.env.REDIS_URL;

  if (!redisUrl) {
    throw new Error("REDIS_URL environment variable is missing.");
  }

  const url = new URL(redisUrl);

  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    username: url.username
      ? decodeURIComponent(url.username)
      : undefined,
    password: url.password
      ? decodeURIComponent(url.password)
      : undefined,
    db: url.pathname.length > 1
      ? Number(url.pathname.slice(1))
      : 0,
    tls: url.protocol === "rediss:" ? {} : undefined,
    maxRetriesPerRequest: null,
  };
}

export function getInvoicePdfQueue(): Queue<GenerateInvoicePdfJob> {
  if (!invoicePdfQueue) {
    invoicePdfQueue = new Queue<GenerateInvoicePdfJob>(
      QUEUE_NAME,
      {
        connection: getRedisConnection(),
        defaultJobOptions: {
          attempts: 3,
          backoff: {
            type: "exponential",
            delay: 5000,
          },
          removeOnComplete: {
            age: 7 * 24 * 60 * 60,
            count: 1000,
          },
          removeOnFail: {
            age: 14 * 24 * 60 * 60,
          },
        },
      },
    );
  }

  return invoicePdfQueue;
}

export async function enqueueInvoicePdf(
  input: GenerateInvoicePdfJob,
): Promise<void> {
  if (!input.tenantId || !input.invoiceId) {
    throw new Error("Tenant ID and invoice ID are required.");
  }

  const queue = getInvoicePdfQueue();

  const options: JobsOptions = {
    jobId: `invoice-pdf-${input.invoiceId}`,
  };

  await queue.add(
    "generate",
    input,
    options,
  );
}