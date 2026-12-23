import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { normalizeSupabaseUrl } from "@/lib/supabase/url";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const BUCKET_NAME = "invoice-pdfs";

let supabase: SupabaseClient | undefined;

function getSupabaseClient(): SupabaseClient {
  if (supabase) {
    return supabase;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SECRET_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error("Supabase invoice storage is not configured.");
  }

  supabase = createClient(normalizeSupabaseUrl(url), serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  return supabase;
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

export interface StoreInvoicePdfInput {
  tenantId: string;
  invoiceId: string;
  pdfBuffer: Buffer;
}

export interface StoreInvoicePdfResult {
  storageKey: string;
}

export async function storeInvoicePdf(
  input: StoreInvoicePdfInput,
): Promise<StoreInvoicePdfResult> {
  if (!Buffer.isBuffer(input.pdfBuffer) || input.pdfBuffer.length === 0) {
    throw new Error("A valid, non-empty PDF buffer is required.");
  }

  const storageKey = getInvoicePdfStorageKey(
    input.tenantId,
    input.invoiceId,
  );

  const { error } = await getSupabaseClient()
    .storage
    .from(BUCKET_NAME)
    .upload(storageKey, input.pdfBuffer, {
      contentType: "application/pdf",
      cacheControl: "0",
      upsert: true,
    });

  if (error) {
    throw new Error(`Invoice PDF upload failed: ${error.message}`);
  }

  return { storageKey };
}

export async function createInvoicePdfDownloadUrl(input: {
  storageKey: string;
  tenantId: string;
  invoiceId: string;
  invoiceNumber: string;
}): Promise<string> {
  assertInvoicePdfStorageKey(
    input.storageKey,
    input.tenantId,
    input.invoiceId,
  );

  const filename = input.invoiceNumber.replace(
    /[^a-zA-Z0-9._-]/g,
    "_",
  );

  const { data, error } = await getSupabaseClient()
    .storage
    .from(BUCKET_NAME)
    .createSignedUrl(input.storageKey, 300, {
      download: `${filename}.pdf`,
    });

  if (error || !data?.signedUrl) {
    throw new Error(
      `Could not create invoice PDF download link: ${
        error?.message ?? "Unknown storage error"
      }`,
    );
  }

  return data.signedUrl;
}

export async function deleteInvoicePdf(
  storageKey: string,
): Promise<void> {
  const keyMatch = storageKey.match(
    /^([0-9a-f-]{36})\/invoices\/([0-9a-f-]{36})\/invoice\.pdf$/i,
  );

  if (
    !keyMatch ||
    !UUID_REGEX.test(keyMatch[1]) ||
    !UUID_REGEX.test(keyMatch[2])
  ) {
    throw new Error("Invalid invoice PDF storage key.");
  }

  const { error } = await getSupabaseClient()
    .storage
    .from(BUCKET_NAME)
    .remove([storageKey]);

  if (error) {
    throw new Error(`Invoice PDF deletion failed: ${error.message}`);
  }
}