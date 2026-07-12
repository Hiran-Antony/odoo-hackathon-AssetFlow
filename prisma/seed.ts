import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const day = 24 * 60 * 60 * 1000;
const minute = 60 * 1000;
const now = new Date();
const daysAgo = (n: number) => new Date(now.getTime() - n * day);
const daysFromNow = (n: number) => new Date(now.getTime() + n * day);
const minutesAgo = (n: number) => new Date(now.getTime() - n * minute);

async function main() {
  // wipe (order matters for FKs)
  await prisma.notification.deleteMany();
  await prisma.activityLog.deleteMany();
  await prisma.ledgerEntry.deleteMany();
  await prisma.offboardingItem.deleteMany();
  await prisma.offboardingCase.deleteMany();
  await prisma.auditItem.deleteMany();
  await prisma.auditCycle.deleteMany();
  await prisma.maintenanceRequest.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.bookingBundle.deleteMany();
  await prisma.marketplaceListing.deleteMany();
  await prisma.transferRequest.deleteMany();
  await prisma.allocation.deleteMany();
  await prisma.asset.deleteMany();
  await prisma.assetCategory.deleteMany();
  await prisma.user.deleteMany();
  await prisma.department.deleteMany();
  await prisma.organization.deleteMany();

  const hash = (p: string) => bcrypt.hashSync(p, 10);

  const org = await prisma.organization.create({ data: { name: "AssetFlow Demo Co.", slug: "assetflow-demo" } });
  const orgId = org.id;

  const eng = await prisma.department.create({ data: { organizationId: orgId, name: "Engineering" } });
  const hr = await prisma.department.create({ data: { organizationId: orgId, name: "HR" } });
  const ops = await prisma.department.create({ data: { organizationId: orgId, name: "Operations" } });

  const admin = await prisma.user.create({
    data: { organizationId: orgId, name: "Admin User", email: "admin@assetflow.com", password: hash("admin123"), role: "ADMIN" },
  });
  const manager = await prisma.user.create({
    data: { organizationId: orgId, name: "Raj Kumar", email: "manager@assetflow.com", password: hash("manager123"), role: "ASSET_MANAGER", departmentId: ops.id },
  });
  const head = await prisma.user.create({
    data: { organizationId: orgId, name: "Meera Nair", email: "head@assetflow.com", password: hash("head123"), role: "DEPARTMENT_HEAD", departmentId: eng.id },
  });
  const priya = await prisma.user.create({
    data: { organizationId: orgId, name: "Priya Sharma", email: "employee1@assetflow.com", password: hash("emp123"), role: "EMPLOYEE", departmentId: eng.id },
  });
  const kumar = await prisma.user.create({
    data: { organizationId: orgId, name: "Kumar Velan", email: "employee2@assetflow.com", password: hash("emp123"), role: "EMPLOYEE", departmentId: ops.id },
  });
  const anita = await prisma.user.create({
    data: { organizationId: orgId, name: "Anita Rao", email: "employee3@assetflow.com", password: hash("emp123"), role: "EMPLOYEE", departmentId: hr.id },
  });

  await prisma.department.update({ where: { id: eng.id }, data: { headId: head.id } });

  const electronics = await prisma.assetCategory.create({
    data: { organizationId: orgId, name: "Electronics", fields: JSON.stringify({ warrantyMonths: "number" }) },
  });
  const furniture = await prisma.assetCategory.create({ data: { organizationId: orgId, name: "Furniture" } });
  const vehicles = await prisma.assetCategory.create({ data: { organizationId: orgId, name: "Vehicles" } });
  const equipment = await prisma.assetCategory.create({ data: { organizationId: orgId, name: "Equipment" } });

  type Seed = {
    name: string;
    categoryId: string;
    status?: string;
    isBookable?: boolean;
    location?: string;
    departmentId?: string;
    condition?: string;
    cost?: number;
    serial?: string;
  };
  const assetSeeds: Seed[] = [
    { name: 'MacBook Pro 16"', categoryId: electronics.id, status: "ALLOCATED", location: "Engineering Floor", departmentId: eng.id, cost: 250000, serial: "MBP-2024-001" },
    { name: "Dell Latitude 5440", categoryId: electronics.id, status: "ALLOCATED", location: "Ops Desk 4", departmentId: ops.id, cost: 85000, serial: "DL-5440-114" },
    { name: "ThinkPad X1 Carbon", categoryId: electronics.id, status: "AVAILABLE", location: "IT Storeroom", departmentId: hr.id, cost: 145000, serial: "TP-X1-778" },
    { name: 'LG UltraFine 27" Monitor', categoryId: electronics.id, status: "AVAILABLE", location: "IT Storeroom", cost: 42000 },
    { name: "iPhone 15 (Test Device)", categoryId: electronics.id, status: "ALLOCATED", location: "QA Lab", departmentId: eng.id, cost: 80000 },
    { name: "Canon EOS R6 Camera", categoryId: electronics.id, status: "UNDER_MAINTENANCE", location: "Media Room", condition: "Needs Repair", cost: 210000 },
    { name: "Epson Projector EB-X51", categoryId: electronics.id, status: "AVAILABLE", isBookable: true, location: "Conference Room A", cost: 38000 },
    { name: "Conference Room B2", categoryId: equipment.id, status: "AVAILABLE", isBookable: true, location: "2nd Floor" },
    { name: "Conference Room A1", categoryId: equipment.id, status: "AVAILABLE", isBookable: true, location: "1st Floor" },
    { name: "Herman Miller Aeron Chair", categoryId: furniture.id, status: "ALLOCATED", location: "Engineering Floor", departmentId: eng.id, cost: 95000 },
    { name: "Standing Desk (Electric)", categoryId: furniture.id, status: "AVAILABLE", location: "Storage B", cost: 32000 },
    { name: "Toyota Innova (Pool Car)", categoryId: vehicles.id, status: "AVAILABLE", isBookable: true, location: "Basement Parking", cost: 2200000 },
    { name: "Honda Activa (Courier)", categoryId: vehicles.id, status: "ALLOCATED", location: "Basement Parking", departmentId: ops.id, cost: 90000 },
    { name: "Drill Machine Bosch GSB", categoryId: equipment.id, status: "LOST", location: "Maintenance Bay", condition: "Unknown", cost: 12000 },
    { name: "Old Dell Optiplex Tower", categoryId: electronics.id, status: "RETIRED", location: "Storage B", condition: "Poor", cost: 55000 },
  ];

  const assets = [] as { id: string; tag: string; name: string; status: string }[];
  for (let i = 0; i < assetSeeds.length; i++) {
    const s = assetSeeds[i];
    const a = await prisma.asset.create({
      data: {
        organizationId: orgId,
        tag: `AF-${String(i + 1).padStart(4, "0")}`,
        name: s.name,
        categoryId: s.categoryId,
        status: s.status ?? "AVAILABLE",
        isBookable: s.isBookable ?? false,
        location: s.location,
        departmentId: s.departmentId,
        condition: s.condition ?? "Good",
        acquisitionCost: s.cost,
        acquisitionDate: daysAgo(200 + i * 10),
        serialNumber: s.serial,
      },
    });
    assets.push(a);
  }

  const [macbook, dell, , , iphone, camera, , roomB2, , chair, , innova, activa] = assets;

  // 5 allocations — 2 overdue
  await prisma.allocation.create({
    data: { assetId: macbook.id, userId: priya.id, status: "ACTIVE", createdAt: daysAgo(27), expectedReturn: daysAgo(11), conditionOut: "Good" },
  });
  await prisma.allocation.create({
    data: { assetId: dell.id, userId: kumar.id, status: "ACTIVE", createdAt: daysAgo(40), expectedReturn: daysFromNow(20), conditionOut: "Good" },
  });
  await prisma.allocation.create({
    data: { assetId: iphone.id, userId: head.id, status: "ACTIVE", createdAt: daysAgo(15), expectedReturn: daysAgo(2), conditionOut: "Good" },
  });
  await prisma.allocation.create({
    data: { assetId: chair.id, userId: priya.id, status: "ACTIVE", createdAt: daysAgo(90), conditionOut: "Good" },
  });
  await prisma.allocation.create({
    data: { assetId: activa.id, userId: kumar.id, status: "ACTIVE", createdAt: daysAgo(10), expectedReturn: daysFromNow(5), conditionOut: "Good" },
  });
  // some history for the digital twin timeline
  await prisma.allocation.create({
    data: { assetId: macbook.id, userId: kumar.id, status: "RETURNED", createdAt: daysAgo(120), returnedAt: daysAgo(60), conditionOut: "Good", conditionIn: "Good" },
  });

  // CUSTODY TRUST SCORE demo data — Priya: clean history (Excellent). Kumar: late + degraded (Risky).
  await prisma.allocation.create({
    data: { assetId: chair.id, userId: priya.id, status: "RETURNED", createdAt: daysAgo(200), expectedReturn: daysAgo(180), returnedAt: daysAgo(181), conditionOut: "Good", conditionIn: "Good" },
  });
  await prisma.allocation.create({
    data: { assetId: activa.id, userId: priya.id, status: "RETURNED", createdAt: daysAgo(150), expectedReturn: daysAgo(140), returnedAt: daysAgo(141), conditionOut: "Good", conditionIn: "Good" },
  });
  await prisma.allocation.create({
    data: { assetId: innova.id, userId: kumar.id, status: "RETURNED", createdAt: daysAgo(100), expectedReturn: daysAgo(90), returnedAt: daysAgo(80), conditionOut: "Good", conditionIn: "Fair" },
  });
  await prisma.allocation.create({
    data: { assetId: chair.id, userId: kumar.id, status: "RETURNED", createdAt: daysAgo(70), expectedReturn: daysAgo(65), returnedAt: daysAgo(55), conditionOut: "Fair", conditionIn: "Needs Repair" },
  });
  await prisma.allocation.create({
    data: { assetId: macbook.id, userId: anita.id, status: "RETURNED", createdAt: daysAgo(60), expectedReturn: daysAgo(50), returnedAt: daysAgo(51), conditionOut: "Good", conditionIn: "Good" },
  });
  await prisma.allocation.create({
    data: { assetId: dell.id, userId: anita.id, status: "RETURNED", createdAt: daysAgo(30), expectedReturn: daysAgo(25), returnedAt: daysAgo(18), conditionOut: "Good", conditionIn: "Good" },
  });

  // bookings
  const at = (d: Date, h: number) => { const x = new Date(d); x.setHours(h, 0, 0, 0); return x; };
  await prisma.booking.create({
    data: { assetId: roomB2.id, userId: manager.id, startTime: at(daysFromNow(1), 9), endTime: at(daysFromNow(1), 10), status: "UPCOMING" },
  });
  await prisma.booking.create({
    data: { assetId: roomB2.id, userId: anita.id, startTime: at(daysAgo(0), Math.max(0, now.getHours() - 1)), endTime: at(daysAgo(0), now.getHours() + 1), status: "ONGOING" },
  });
  await prisma.booking.create({
    data: { assetId: innova.id, userId: head.id, startTime: at(daysFromNow(2), 8), endTime: at(daysFromNow(2), 18), status: "UPCOMING" },
  });

  // PREDICTIVE ANALYTICS demo — Room B2 booked on the same weekday for 5 of the last 8 weeks
  // (recurring pattern → High-risk Conflict Forecast); Room A1 booked less regularly (Medium risk).
  const targetDow = new Date(daysAgo(7)).getDay();
  const alignToWeekday = (d: Date) => { const x = new Date(d); const diff = (targetDow - x.getDay() + 7) % 7; x.setDate(x.getDate() + diff); return x; };
  for (const weeksBack of [1, 2, 3, 5, 7]) {
    const day = alignToWeekday(daysAgo(weeksBack * 7));
    await prisma.booking.create({
      data: { assetId: roomB2.id, userId: anita.id, startTime: at(day, 14), endTime: at(day, 15), status: "COMPLETED" },
    });
  }
  for (const weeksBack of [2, 5, 6]) {
    const day = alignToWeekday(daysAgo(weeksBack * 7 + 1));
    await prisma.booking.create({
      data: { assetId: assets[8].id, userId: manager.id, startTime: at(day, 11), endTime: at(day, 12), status: "COMPLETED" },
    });
  }

  // DEMAND TREND demo — Electronics allocations spiking in the last 30 days vs the prior 30,
  // with only 1 AVAILABLE unit left → shortage risk flagged.
  for (let i = 0; i < 5; i++) {
    await prisma.allocation.create({
      data: { assetId: macbook.id, userId: [priya, kumar, anita][i % 3].id, status: "RETURNED", createdAt: daysAgo(3 + i * 4), returnedAt: daysAgo(2 + i * 4), conditionOut: "Good", conditionIn: "Good" },
    });
  }
  for (let i = 0; i < 2; i++) {
    await prisma.allocation.create({
      data: { assetId: dell.id, userId: [kumar, anita][i].id, status: "RETURNED", createdAt: daysAgo(35 + i * 10), returnedAt: daysAgo(34 + i * 10), conditionOut: "Good", conditionIn: "Good" },
    });
  }

  // NEGOTIATION ENGINE demo — iPhone 15 held by Meera (Dept Head): active PENDING request (near escalation)
  // + a second request auto-queued behind it.
  await prisma.transferRequest.create({
    data: {
      assetId: iphone.id, fromUserId: head.id, toUserId: priya.id, status: "PENDING",
      proposedDate: daysFromNow(1), lastActionAt: minutesAgo(4), createdAt: minutesAgo(4),
    },
  });
  await prisma.transferRequest.create({
    data: {
      assetId: iphone.id, fromUserId: head.id, toUserId: kumar.id, status: "QUEUED", queuePosition: 1,
      proposedDate: daysFromNow(3), createdAt: minutesAgo(2),
    },
  });
  // COUNTERED demo — MacBook held by Priya (overdue); Kumar requested, Priya countered with a later date.
  await prisma.transferRequest.create({
    data: {
      assetId: macbook.id, fromUserId: priya.id, toUserId: kumar.id, status: "COUNTERED",
      proposedDate: daysFromNow(1), counterDate: daysFromNow(4), createdAt: daysAgo(1), lastActionAt: daysAgo(0),
    },
  });

  // CROSS-DEPARTMENT MARKETPLACE demo — HR offers its idle ThinkPad to other departments.
  await prisma.marketplaceListing.create({
    data: {
      assetId: assets[2].id, listedByUserId: anita.id, fromDepartmentId: hr.id,
      note: "Idle since remote-work transition — happy to lend to Engineering or Ops.", status: "OPEN",
    },
  });
  await prisma.asset.update({ where: { id: assets[2].id }, data: { status: "RESERVED" } });

  // BUNDLE BOOKING demo — Room A1 + Projector reserved together for a client demo.
  const roomA1 = assets[8];
  const projector = assets[6];
  await prisma.bookingBundle.create({
    data: {
      name: "Client Demo Setup", userId: manager.id,
      bookings: {
        create: [
          { assetId: roomA1.id, userId: manager.id, startTime: at(daysFromNow(3), 14), endTime: at(daysFromNow(3), 16), status: "UPCOMING" },
          { assetId: projector.id, userId: manager.id, startTime: at(daysFromNow(3), 14), endTime: at(daysFromNow(3), 16), status: "UPCOMING" },
        ],
      },
    },
  });

  // maintenance
  await prisma.maintenanceRequest.create({
    data: {
      assetId: camera.id, userId: anita.id, issue: "Lens autofocus failing intermittently; error E18 on power-up.",
      priority: "HIGH", status: "IN_PROGRESS", createdAt: daysAgo(4),
      aiSeverity: "High", aiCategory: "Optical / Mechanical", aiSummary: "Autofocus mechanism fault, likely lens assembly wear.",
    },
  });
  await prisma.maintenanceRequest.create({
    data: {
      assetId: macbook.id, userId: priya.id, issue: "Battery drains from 100% to 20% in under 2 hours.",
      priority: "MEDIUM", status: "PENDING", createdAt: minutesAgo(4), lastActionAt: minutesAgo(4),
    },
  });
  await prisma.maintenanceRequest.create({
    data: { assetId: dell.id, userId: kumar.id, issue: "Two dead pixels on screen.", priority: "LOW", status: "REJECTED", createdAt: daysAgo(20) },
  });
  await prisma.maintenanceRequest.create({
    data: { assetId: activa.id, userId: kumar.id, issue: "Brake pads worn, squealing noise.", priority: "CRITICAL", status: "RESOLVED", createdAt: daysAgo(35), resolvedAt: daysAgo(30) },
  });

  // audit cycle with one repeat-damage asset (camera) for retirement-signal demo
  const cycle = await prisma.auditCycle.create({
    data: {
      name: "Q2 Engineering Audit", scope: "Engineering", startDate: daysAgo(45), endDate: daysAgo(30),
      status: "CLOSED", auditorIds: JSON.stringify([head.id]),
      aiSummary: "12 assets verified. Canon EOS R6 flagged DAMAGED (second consecutive cycle) — recommend retirement review. Drill Machine reported MISSING; escalated to LOST.",
    },
  });
  for (const a of [macbook, dell, camera, assets[13]]) {
    await prisma.auditItem.create({
      data: {
        auditCycleId: cycle.id, assetId: a.id,
        finding: a.id === camera.id ? "DAMAGED" : a.id === assets[13].id ? "MISSING" : "VERIFIED",
      },
    });
  }
  await prisma.asset.update({ where: { id: camera.id }, data: { discrepancyCount: 2 } });
  await prisma.asset.update({ where: { id: assets[13].id }, data: { discrepancyCount: 1 } });

  // activity + notifications
  const log = (userId: string, action: string, assetId?: string) =>
    prisma.activityLog.create({ data: { userId, action, assetId } });
  await log(manager.id, `Allocated ${macbook.tag} (${macbook.name}) to Priya Sharma`, macbook.id);
  await log(manager.id, `Allocated ${dell.tag} (${dell.name}) to Kumar Velan`, dell.id);
  await log(anita.id, `Raised HIGH maintenance request for ${camera.tag}`, camera.id);
  await log(admin.id, `Closed audit cycle "Q2 Engineering Audit"`);
  await log(manager.id, `Registered asset ${assets[14].tag} as RETIRED`, assets[14].id);

  await prisma.notification.create({
    data: { userId: priya.id, title: "Return overdue", message: `MacBook Pro 16" (AF-0001) was due back 11 days ago.`, type: "OVERDUE" },
  });
  await prisma.notification.create({
    data: { userId: manager.id, title: "Maintenance pending approval", message: "Battery issue on AF-0001 awaits your decision.", type: "MAINTENANCE" },
  });

  console.log("Seed complete.");
  console.log("Logins: admin@assetflow.com/admin123, manager@assetflow.com/manager123, head@assetflow.com/head123, employee1@assetflow.com/emp123 (Priya), employee2@assetflow.com/emp123 (Kumar), employee3@assetflow.com/emp123 (Anita)");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
