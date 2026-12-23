
import "dotenv/config";

import { createClient } from "@supabase/supabase-js";
import { Queue, Worker } from "bullmq";

import { renderInvoicePdf } from "./pdf-renderer";
import { createRedisConnection } from "./redis-connection";
import {
  relayInvoiceOutboxEvents,
  type InvoiceOutboxEvent,
} from "./outbox-relay";
import {
  normalizeSupabaseUrl,
  sanitizeInvoicePdfStorageKey,
  uploadInvoicePdf,
} from "./storage";

interface GenerateInvoicePdfJob {
  tenantId: string;
  invoiceId: string;
}

const QUEUE_NAME = "generate-invoice-pdf";
const STORAGE_BUCKET = "invoice-pdfs";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isInvoiceOutboxEvent(
  value: unknown,
): value is InvoiceOutboxEvent {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.tenantId === "string" &&
    typeof value.eventType === "string" &&
    "payload" in value
  );
}

function getRequiredEnvironmentVariable(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`${name} environment variable is missing.`);
  }

  return value;
}

const appUrl = getRequiredEnvironmentVariable("APP_URL").replace(/\/$/, "");

const workerSecret = getRequiredEnvironmentVariable(
  "INTERNAL_WORKER_SECRET",
);

const supabaseUrl =
  process.env.SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL;

if (!supabaseUrl) {
  throw new Error(
    "SUPABASE_URL or NEXT_PUBLIC_SUPABASE_URL is required.",
  );
}

const supabaseSecretKey = getRequiredEnvironmentVariable(
  "SUPABASE_SECRET_KEY",
);

const storageClient = createClient(
  normalizeSupabaseUrl(supabaseUrl),
  supabaseSecretKey,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  },
);

const pdfQueue = new Queue<GenerateInvoicePdfJob>(QUEUE_NAME, {
  connection: createRedisConnection(),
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
});

async function internalRequest(
  path: string,
  init: RequestInit,
  tenantId?: string,
): Promise<Response> {
  const headers = new Headers(init.headers);

  headers.set("Authorization", `Bearer ${workerSecret}`);

  if (tenantId) {
    headers.set("X-Tenant-ID", tenantId);
  }

  const response = await fetch(`${appUrl}${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });

  if (!response.ok) {
    const responseText = (await response.text()).slice(0, 500);

    throw new Error(
      `Internal request failed (${response.status}): ${responseText}`,
    );
  }

  return response;
}

async function processInvoicePdf(
  job: GenerateInvoicePdfJob,
): Promise<void> {
  if (
    !UUID_REGEX.test(job.tenantId) ||
    !UUID_REGEX.test(job.invoiceId)
  ) {
    throw new Error("Invoice PDF job has invalid identifiers.");
  }

  const invoicePath =
    `/api/internal/worker/invoices/${encodeURIComponent(job.invoiceId)}`;

  // Retrieve invoice HTML and its tenant-specific storage key.
  const dataResponse = await internalRequest(
    `${invoicePath}/pdf`,
    { method: "GET" },
    job.tenantId,
  );

  const result: unknown = await dataResponse.json();

  if (
    !isRecord(result) ||
    typeof result.html !== "string" ||
    !result.html.trim() ||
    typeof result.storageKey !== "string" ||
    result.storageKey !==
      `${job.tenantId}/invoices/${job.invoiceId}/invoice.pdf`
  ) {
    throw new Error("The application returned invalid invoice PDF data.");
  }

  // Render invoice HTML into a PDF.
  const pdfBuffer = await renderInvoicePdf({
    html: result.html,
  });

  if (!Buffer.isBuffer(pdfBuffer) || pdfBuffer.length === 0) {
    throw new Error("PDF renderer returned an empty or invalid PDF.");
  }

  try {
    await uploadInvoicePdf({
      client: storageClient,
      bucket: STORAGE_BUCKET,
      tenantId: job.tenantId,
      invoiceId: job.invoiceId,
      storageKey: result.storageKey,
      pdfBuffer,
    });
  } catch (error) {
    console.error("Supabase invoice PDF upload failed:", {
      bucket: STORAGE_BUCKET,
      storageKey: sanitizeInvoicePdfStorageKey(
        result.storageKey,
      ),
      error:
        error instanceof Error
          ? error.message
          : "Unknown upload error.",
    });
    throw error;
  }

  // Tell the application that the PDF is ready.
  await internalRequest(
    `${invoicePath}/complete`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        storageKey: result.storageKey,
      }),
    },
    job.tenantId,
  );

  console.info(
    "Invoice PDF generated and uploaded to Supabase:",
    job.invoiceId,
  );
}

const pdfWorker = new Worker<GenerateInvoicePdfJob>(
  QUEUE_NAME,
  async (job) => processInvoicePdf(job.data),
  {
    connection: createRedisConnection(),
    concurrency: 2,
  },
);

async function reportFinalPdfFailure(
  job: GenerateInvoicePdfJob,
  error: Error,
): Promise<void> {
  if (
    !UUID_REGEX.test(job.tenantId) ||
    !UUID_REGEX.test(job.invoiceId)
  ) {
    throw new Error(
      "Cannot report a PDF failure with invalid identifiers.",
    );
  }

  const path =
    `/api/internal/worker/invoices/${encodeURIComponent(job.invoiceId)}/failure`;

  await internalRequest(
    path,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        error: error.message.slice(0, 1000),
      }),
    },
    job.tenantId,
  );
}

pdfWorker.on("completed", (job) => {
  console.info(`PDF job ${job.id} completed.`);
});

pdfWorker.on("failed", (job, error) => {
  console.error(`PDF job ${job?.id ?? "unknown"} failed:`, error);

  if (
    job &&
    job.attemptsMade >= (job.opts.attempts ?? 1)
  ) {
    void reportFinalPdfFailure(job.data, error).catch(
      (failureError) => {
        console.error(
          "Unable to record final PDF failure:",
          failureError,
        );
      },
    );
  }
});

pdfWorker.on("error", (error) => {
  console.error("PDF worker error:", error);
});

async function claimOutboxEvents(): Promise<InvoiceOutboxEvent[]> {
  const response = await internalRequest(
    "/api/internal/worker/outbox/claim",
    { method: "POST" },
  );

  const result: unknown = await response.json();

  if (
    !isRecord(result) ||
    !Array.isArray(result.events) ||
    !result.events.every(isInvoiceOutboxEvent)
  ) {
    throw new Error(
      "The application returned an invalid outbox response.",
    );
  }

  return result.events;
}

async function runOutboxRelay(): Promise<void> {
  while (!stopping) {
    try {
      const events = await claimOutboxEvents();

      await relayInvoiceOutboxEvents(events, {
        enqueue: async (message) => {
          await pdfQueue.add(
            "generate",
            {
              tenantId: message.tenantId,
              invoiceId: message.invoiceId,
            },
            {
              jobId: `invoice-pdf-${message.outboxEventId}`,
            },
          );
        },

        complete: async (event) => {
          await internalRequest(
            `/api/internal/worker/outbox/${encodeURIComponent(event.id)}/complete`,
            { method: "POST" },
            event.tenantId,
          );
        },

        fail: async (event, error, retryable) => {
          await internalRequest(
            `/api/internal/worker/outbox/${encodeURIComponent(event.id)}/fail`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                error,
                retryable,
              }),
            },
            event.tenantId,
          );
        },
      });
    } catch (error) {
      console.error("Outbox relay iteration failed:", error);
    }

    await new Promise((resolve) => setTimeout(resolve, 5_000));
  }
}

let stopping = false;

const relayPromise = runOutboxRelay();

async function shutdown(signal: string): Promise<void> {
  if (stopping) {
    return;
  }

  stopping = true;

  console.info(
    `Received ${signal}; shutting down invoice worker.`,
  );

  await Promise.all([
    pdfWorker.close(),
    pdfQueue.close(),
  ]);

  await relayPromise;

  console.info("Invoice worker shut down safely.");
}

process.once("SIGINT", () => {
  void shutdown("SIGINT");
});

process.once("SIGTERM", () => {
  void shutdown("SIGTERM");
});

console.info(
  "Invoice PDF worker and Supabase outbox relay are running.",
);