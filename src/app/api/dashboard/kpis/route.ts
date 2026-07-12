import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse } from "@/lib/auth";

// Role-filtered KPIs: Admin/Manager org-wide, DeptHead department-only, Employee personal.
export async function GET() {
  const user = requireUser();
  if (isErrorResponse(user)) return user;

  const assetWhere =
    user.role === "DEPARTMENT_HEAD" && user.departmentId
      ? { organizationId: user.organizationId, departmentId: user.departmentId }
      : { organizationId: user.organizationId };

  if (user.role === "EMPLOYEE") {
    const [myAllocations, myBookings, myMaintenance, myOverdue] = await Promise.all([
      prisma.allocation.count({ where: { userId: user.id, status: "ACTIVE" } }),
      prisma.booking.count({ where: { userId: user.id, status: { in: ["UPCOMING", "ONGOING"] } } }),
      prisma.maintenanceRequest.count({ where: { userId: user.id, status: { in: ["PENDING", "APPROVED", "IN_PROGRESS"] } } }),
      prisma.allocation.count({ where: { userId: user.id, status: "ACTIVE", expectedReturn: { lt: new Date() } } }),
    ]);
    return NextResponse.json({
      scope: "personal",
      kpis: [
        { key: "myAssets", label: "My Assets", value: myAllocations },
        { key: "myBookings", label: "My Bookings", value: myBookings },
        { key: "myMaintenance", label: "Open Requests", value: myMaintenance },
        { key: "overdue", label: "Overdue Returns", value: myOverdue, danger: true },
      ],
    });
  }

  const [available, allocated, maintenance, overdue, pendingTransfers, pendingMaintenance, lost] =
    await Promise.all([
      prisma.asset.count({ where: { ...assetWhere, status: "AVAILABLE" } }),
      prisma.asset.count({ where: { ...assetWhere, status: "ALLOCATED" } }),
      prisma.asset.count({ where: { ...assetWhere, status: "UNDER_MAINTENANCE" } }),
      prisma.allocation.count({ where: { status: "ACTIVE", expectedReturn: { lt: new Date() }, asset: { organizationId: user.organizationId } } }),
      prisma.transferRequest.count({ where: { status: "PENDING", asset: { organizationId: user.organizationId } } }),
      prisma.maintenanceRequest.count({ where: { status: "PENDING", asset: { organizationId: user.organizationId } } }),
      prisma.asset.count({ where: { ...assetWhere, status: "LOST" } }),
    ]);

  return NextResponse.json({
    scope: user.role === "DEPARTMENT_HEAD" ? "department" : "organization",
    kpis: [
      { key: "available", label: "Available", value: available },
      { key: "allocated", label: "Allocated", value: allocated },
      { key: "maintenance", label: "In Maintenance", value: maintenance },
      { key: "overdue", label: "Overdue Returns", value: overdue, danger: true },
      { key: "transfers", label: "Pending Transfers", value: pendingTransfers },
      { key: "requests", label: "Pending Maintenance", value: pendingMaintenance },
      { key: "lost", label: "Lost Assets", value: lost, danger: lost > 0 },
    ],
  });
}
