import "server-only";

import { Queue } from "bullmq";

import { redisConnection } from "@/lib/queue/redis-connection";

export const INVOICE_PDF_QUEUE_NAME = "generate-invoice-pdf";

export type GenerateInvoicePdfJob = {
  tenantId: string;
  invoiceId: string;
};

export const invoicePdfQueue = new Queue<GenerateInvoicePdfJob>(
  INVOICE_PDF_QUEUE_NAME,
  {
    connection: redisConnection,
    defaultJobOptions: {
      attempts: 5,

      backoff: {
        type: "exponential",
        delay: 5_000,
      },

      removeOnComplete: {
        age: 7 * 24 * 60 * 60,
        count: 1_000,
      },

      removeOnFail: {
        age: 30 * 24 * 60 * 60,
      },
    },
  },
);

export async function enqueueInvoicePdf(
  input: GenerateInvoicePdfJob,
  outboxEventId: string,
) {
  if (!input.tenantId || !input.invoiceId || !outboxEventId) {
    throw new Error("Invoice PDF queue data is incomplete.");
  }

  return invoicePdfQueue.add(
    "generate",
    input,
    {
      // BullMQ job IDs must not contain colons.
      jobId: `invoice-pdf-${outboxEventId}`,
    },
  );
}