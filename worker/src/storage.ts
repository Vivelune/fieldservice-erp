const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function normalizeSupabaseUrl(value: string): string {
  const trimmed = value.trim();

  if (!trimmed) {
    throw new Error("Supabase URL cannot be empty.");
  }

  let url: URL;

  try {
    url = new URL(trimmed);
  } catch {
    throw new Error("Supabase URL must be a valid HTTP(S) URL.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Supabase URL must use HTTP or HTTPS.");
  }

  if (url.search || url.hash) {
    throw new Error("Supabase URL cannot contain query or hash parameters.");
  }

  const path = url.pathname.replace(/\/+$/, "");

  if (path && path !== "/rest/v1") {
    throw new Error(
      "Supabase URL must be the base project URL or end with /rest/v1.",
    );
  }

  url.pathname = "";
  url.search = "";
  url.hash = "";

  return url.toString().replace(/\/$/, "");
}

export function getInvoicePdfStorageKey(
  tenantId: string,
  invoiceId: string,
): string {
  if (!UUID_REGEX.test(tenantId) || !UUID_REGEX.test(invoiceId)) {
    throw new Error("Valid tenant and invoice IDs are required.");
  }

  return `${tenantId}/invoices/${invoiceId}/invoice.pdf`;
}

export function assertInvoicePdfStorageKey(
  storageKey: string,
  tenantId: string,
  invoiceId: string,
): void {
  const expectedKey = getInvoicePdfStorageKey(tenantId, invoiceId);

  if (storageKey !== expectedKey) {
    throw new Error(
      "Invoice PDF storage key does not match the tenant and invoice.",
    );
  }
}

export function sanitizeInvoicePdfStorageKey(
  storageKey: string,
): string {
  const match = storageKey.match(
    /^([0-9a-f-]{36})\/invoices\/([0-9a-f-]{36})\/invoice\.pdf$/i,
  );

  if (
    !match ||
    !UUID_REGEX.test(match[1]) ||
    !UUID_REGEX.test(match[2])
  ) {
    return "invalid-storage-key";
  }

  return storageKey;
}

export interface InvoicePdfStorageClient {
  storage: {
    from(bucket: string): {
      upload(
        path: string,
        file: Buffer,
        options: {
          contentType: string;
          cacheControl: string;
          upsert: boolean;
        },
      ): Promise<{
        error: { message: string } | null;
      }>;
    };
  };
}

export async function uploadInvoicePdf(input: {
  client: InvoicePdfStorageClient;
  bucket: string;
  tenantId: string;
  invoiceId: string;
  storageKey: string;
  pdfBuffer: Buffer;
}): Promise<void> {
  assertInvoicePdfStorageKey(
    input.storageKey,
    input.tenantId,
    input.invoiceId,
  );

  if (!Buffer.isBuffer(input.pdfBuffer) || input.pdfBuffer.length === 0) {
    throw new Error("A valid non-empty PDF buffer is required.");
  }

  const { error } = await input.client.storage
    .from(input.bucket)
    .upload(input.storageKey, input.pdfBuffer, {
      contentType: "application/pdf",
      cacheControl: "0",
      upsert: true,
    });

  if (error) {
    throw new Error(
      `Supabase invoice PDF upload failed: ${error.message}`,
    );
  }
}
