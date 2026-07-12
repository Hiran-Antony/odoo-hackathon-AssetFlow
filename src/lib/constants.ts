export const ROLES = ["ADMIN", "ASSET_MANAGER", "DEPARTMENT_HEAD", "EMPLOYEE"] as const;
export type Role = (typeof ROLES)[number];

export const ASSET_STATUSES = [
  "AVAILABLE",
  "ALLOCATED",
  "RESERVED",
  "UNDER_MAINTENANCE",
  "LOST",
  "RETIRED",
  "DISPOSED",
] as const;
export type AssetStatus = (typeof ASSET_STATUSES)[number];

export const ALLOC_STATUSES = ["ACTIVE", "RETURNED", "OVERDUE", "TRANSFERRED"] as const;
export const APPROVAL_STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;
export const BOOKING_STATUSES = ["UPCOMING", "ONGOING", "COMPLETED", "CANCELLED"] as const;
export const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
export const MAINTENANCE_STATUSES = [
  "PENDING",
  "APPROVED",
  "REJECTED",
  "IN_PROGRESS",
  "RESOLVED",
] as const;
export const AUDIT_STATUSES = ["OPEN", "IN_PROGRESS", "CLOSED"] as const;
export const AUDIT_FINDINGS = ["VERIFIED", "MISSING", "DAMAGED"] as const;

export const STATUS_COLORS: Record<string, string> = {
  AVAILABLE: "#10B981",
  ALLOCATED: "#6366F1",
  RESERVED: "#F59E0B",
  UNDER_MAINTENANCE: "#F97316",
  LOST: "#EF4444",
  RETIRED: "#64748B",
  DISPOSED: "#475569",
};

export const ROLE_LABELS: Record<string, string> = {
  ADMIN: "Admin",
  ASSET_MANAGER: "Asset Manager",
  DEPARTMENT_HEAD: "Department Head",
  EMPLOYEE: "Employee",
};
