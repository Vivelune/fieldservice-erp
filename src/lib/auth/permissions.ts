
import "server-only";

export type UserRole = "OWNER" | "TECHNICIAN";

export type PermissionAction =
  | "VIEW_CUSTOMERS"
  | "CREATE_CUSTOMER"
  | "UPDATE_CUSTOMER"
  | "DELETE_CUSTOMER"
  | "CREATE_JOB"
  | "UPDATE_JOB"
  | "ASSIGN_JOB"
  | "VIEW_ALL_JOBS"
  | "VIEW_ASSIGNED_JOBS"
  | "UPDATE_JOB_STATUS"
  | "UPLOAD_JOB_PHOTO"
  | "CREATE_INVOICE"
  | "UPDATE_INVOICE"
  | "DELETE_INVOICE"
  | "RECORD_PAYMENT"
  | "INVITE_USER"
  | "MANAGE_TEAM"
  | "VIEW_REPORTS"
  | "MANAGE_COMPANY";

const permissions: Record<UserRole, PermissionAction[]> = {
  OWNER: [
    "VIEW_CUSTOMERS",
    "CREATE_CUSTOMER",
    "UPDATE_CUSTOMER",
    "DELETE_CUSTOMER",
    "CREATE_JOB",
    "UPDATE_JOB",
    "ASSIGN_JOB",
    "VIEW_ALL_JOBS",
    "VIEW_ASSIGNED_JOBS",
    "UPDATE_JOB_STATUS",
    "UPLOAD_JOB_PHOTO",
    "CREATE_INVOICE",
    "UPDATE_INVOICE",
    "DELETE_INVOICE",
    "RECORD_PAYMENT",
    "INVITE_USER",
    "MANAGE_TEAM",
    "VIEW_REPORTS",
    "MANAGE_COMPANY",
  ],

  TECHNICIAN: [
    "VIEW_ASSIGNED_JOBS",
    "UPDATE_JOB_STATUS",
    "UPLOAD_JOB_PHOTO",
  ],
};

export function can(
  role: UserRole,
  action: PermissionAction,
): boolean {
  return permissions[role]?.includes(action) ?? false;
}

export class PermissionDeniedError extends Error {
  constructor(message = "You do not have permission to perform this action.") {
    super(message);
    this.name = "PermissionDeniedError";
  }
}

export function requirePermission(
  role: UserRole,
  action: PermissionAction,
  message?: string,
): void {
  if (!can(role, action)) {
    throw new PermissionDeniedError(message);
  }
}
