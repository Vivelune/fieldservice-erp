import { describe, expect, it } from "vitest";

import {
  can,
  PermissionDeniedError,
  requirePermission,
} from "@/lib/auth/permissions";

describe("role permissions", () => {
  it("does not allow technicians to invite users", () => {
    expect(can("TECHNICIAN", "INVITE_USER")).toBe(false);
  });

  it("does not allow technicians to create invoices", () => {
    expect(can("TECHNICIAN", "CREATE_INVOICE")).toBe(false);
  });

  it("preserves owner permissions", () => {
    expect(can("OWNER", "INVITE_USER")).toBe(true);
    expect(can("OWNER", "CREATE_INVOICE")).toBe(true);
    expect(can("OWNER", "MANAGE_TEAM")).toBe(true);
  });

  it("throws a permission error for denied server actions", () => {
    expect(() =>
      requirePermission(
        "TECHNICIAN",
        "INVITE_USER",
        "Only company owners can invite technicians.",
      ),
    ).toThrow(PermissionDeniedError);
  });
});
