import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const storageMocks = vi.hoisted(() => ({
  upload: vi.fn(),
  from: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    storage: {
      from: storageMocks.from,
    },
  })),
}));

import {
  assertInvoicePdfStorageKey,
  getInvoicePdfStorageKey,
  storeInvoicePdf,
} from "@/server/invoices/invoice-pdf-storage";
import { normalizeSupabaseUrl } from "@/lib/supabase/url";

describe("invoice PDF storage keys", () => {
  it("uses a stable tenant-scoped key for retries", () => {
    expect(
      getInvoicePdfStorageKey(
        "a1000000-0000-4000-8000-000000000001",
        "a2000000-0000-4000-8000-000000000001",
      ),
    ).toBe(
      "a1000000-0000-4000-8000-000000000001/invoices/a2000000-0000-4000-8000-000000000001/invoice.pdf",
    );
  });

  it("rejects invalid tenant or invoice identifiers", () => {
    expect(() =>
      getInvoicePdfStorageKey(
        "not-a-tenant",
        "a2000000-0000-4000-8000-000000000001",
      ),
    ).toThrow("Valid tenant and invoice IDs are required.");
  });

  it("rejects leading slashes and duplicate bucket prefixes", () => {
    const tenantId = "a1000000-0000-4000-8000-000000000001";
    const invoiceId = "a2000000-0000-4000-8000-000000000001";
    const validKey = getInvoicePdfStorageKey(tenantId, invoiceId);

    expect(() =>
      assertInvoicePdfStorageKey(
        `/${validKey}`,
        tenantId,
        invoiceId,
      ),
    ).toThrow("storage key");

    expect(() =>
      assertInvoicePdfStorageKey(
        `invoice-pdfs/${validKey}`,
        tenantId,
        invoiceId,
      ),
    ).toThrow("storage key");
  });

  it("rejects invalid relative paths", () => {
    expect(() =>
      assertInvoicePdfStorageKey(
        "tenant/invoices/invoice/invoice.pdf",
        "a1000000-0000-4000-8000-000000000001",
        "a2000000-0000-4000-8000-000000000001",
      ),
    ).toThrow("storage key");
  });
});

describe("Supabase URL normalization", () => {
  it("normalizes the REST URL to the base project URL", () => {
    expect(
      normalizeSupabaseUrl(
        "https://project.supabase.co/rest/v1/",
      ),
    ).toBe("https://project.supabase.co");
  });

  it("rejects non-project paths", () => {
    expect(() =>
      normalizeSupabaseUrl(
        "https://project.supabase.co/storage/v1",
      ),
    ).toThrow("base project URL");
  });
});

describe("invoice PDF uploads", () => {
  beforeEach(() => {
    storageMocks.upload.mockReset();
    storageMocks.from.mockReset();
    storageMocks.from.mockReturnValue({
      upload: storageMocks.upload,
    });

    process.env.NEXT_PUBLIC_SUPABASE_URL =
      "https://project.supabase.co";
    process.env.SUPABASE_SECRET_KEY = "test-secret";
  });

  it("uploads to the private bucket with an idempotent object key", async () => {
    storageMocks.upload.mockResolvedValue({
      error: null,
    });

    const result = await storeInvoicePdf({
      tenantId: "a1000000-0000-4000-8000-000000000001",
      invoiceId: "a2000000-0000-4000-8000-000000000001",
      pdfBuffer: Buffer.from("%PDF-1.4"),
    });

    expect(result.storageKey).toBe(
      "a1000000-0000-4000-8000-000000000001/invoices/a2000000-0000-4000-8000-000000000001/invoice.pdf",
    );
    expect(storageMocks.from).toHaveBeenCalledWith("invoice-pdfs");
    expect(storageMocks.upload).toHaveBeenCalledWith(
      result.storageKey,
      expect.any(Buffer),
      {
        contentType: "application/pdf",
        cacheControl: "0",
        upsert: true,
      },
    );
  });

  it("propagates upload failures for caller retry handling", async () => {
    storageMocks.upload.mockResolvedValue({
      error: {
        message: "Upload rejected.",
      },
    });

    await expect(
      storeInvoicePdf({
        tenantId: "a1000000-0000-4000-8000-000000000001",
        invoiceId: "a2000000-0000-4000-8000-000000000001",
        pdfBuffer: Buffer.from("%PDF-1.4"),
      }),
    ).rejects.toThrow("Upload rejected.");
  });
});
