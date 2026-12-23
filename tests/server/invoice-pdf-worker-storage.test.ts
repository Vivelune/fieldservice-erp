import { describe, expect, it, vi } from "vitest";

import {
  assertInvoicePdfStorageKey,
  normalizeSupabaseUrl,
  sanitizeInvoicePdfStorageKey,
  uploadInvoicePdf,
} from "../../worker/src/storage";

const tenantId = "a1000000-0000-4000-8000-000000000001";
const invoiceId = "a2000000-0000-4000-8000-000000000001";
const storageKey =
  `${tenantId}/invoices/${invoiceId}/invoice.pdf`;

describe("worker invoice PDF storage", () => {
  it("normalizes a REST URL to the Supabase project base URL", () => {
    expect(
      normalizeSupabaseUrl(
        "https://project.supabase.co/rest/v1/",
      ),
    ).toBe("https://project.supabase.co");
  });

  it("accepts only the exact tenant invoice object path", () => {
    expect(() =>
      assertInvoicePdfStorageKey(
        storageKey,
        tenantId,
        invoiceId,
      ),
    ).not.toThrow();

    expect(() =>
      assertInvoicePdfStorageKey(
        `invoice-pdfs/${storageKey}`,
        tenantId,
        invoiceId,
      ),
    ).toThrow("storage key");

    expect(() =>
      assertInvoicePdfStorageKey(
        `/${storageKey}`,
        tenantId,
        invoiceId,
      ),
    ).toThrow("storage key");
  });

  it("sanitizes invalid keys before diagnostic logging", () => {
    expect(sanitizeInvoicePdfStorageKey(storageKey)).toBe(
      storageKey,
    );
    expect(
      sanitizeInvoicePdfStorageKey(
        `invoice-pdfs/${storageKey}`,
      ),
    ).toBe("invalid-storage-key");
  });

  it("uploads the relative key with idempotent options", async () => {
    const upload = vi.fn(async () => ({ error: null }));
    const client = {
      storage: {
        from: vi.fn(() => ({ upload })),
      },
    };

    await uploadInvoicePdf({
      client,
      bucket: "invoice-pdfs",
      tenantId,
      invoiceId,
      storageKey,
      pdfBuffer: Buffer.from("%PDF-1.4"),
    });

    expect(client.storage.from).toHaveBeenCalledWith("invoice-pdfs");
    expect(upload).toHaveBeenCalledWith(
      storageKey,
      expect.any(Buffer),
      {
        contentType: "application/pdf",
        cacheControl: "0",
        upsert: true,
      },
    );
  });

  it("propagates upload failures so BullMQ can retry", async () => {
    const upload = vi.fn(async () => ({
      error: {
        message: "Upload rejected.",
      },
    }));
    const client = {
      storage: {
        from: vi.fn(() => ({ upload })),
      },
    };

    await expect(
      uploadInvoicePdf({
        client,
        bucket: "invoice-pdfs",
        tenantId,
        invoiceId,
        storageKey,
        pdfBuffer: Buffer.from("%PDF-1.4"),
      }),
    ).rejects.toThrow("Upload rejected.");
  });
});
