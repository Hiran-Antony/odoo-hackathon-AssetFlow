import { prisma } from "./prisma";
import { notify } from "./services";

// Escalation thresholds — short enough to be visible in a live demo.
// Level 1 fires after 3 minutes pending, level 2 (Admin) after 8 minutes.
const LEVEL_1_MS = 3 * 60 * 1000;
const LEVEL_2_MS = 8 * 60 * 1000;

export function computeEscalationLevel(lastActionAt: Date): 0 | 1 | 2 {
  const age = Date.now() - lastActionAt.getTime();
  if (age >= LEVEL_2_MS) return 2;
  if (age >= LEVEL_1_MS) return 1;
  return 0;
}

export function escalationLabel(level: number): string {
  if (level >= 2) return "Escalated to Admin";
  if (level >= 1) return "Escalated to Dept. Head";
  return "";
}

export function msUntilNextEscalation(lastActionAt: Date, currentLevel: number): number | null {
  const age = Date.now() - lastActionAt.getTime();
  if (currentLevel >= 2) return null;
  const target = currentLevel === 0 ? LEVEL_1_MS : LEVEL_2_MS;
  return Math.max(0, target - age);
}

/**
 * Checks a pending TransferRequest or MaintenanceRequest for escalation and,
 * if the level increased, persists it and notifies the escalation target.
 * Computed lazily on read (no background scheduler needed for a demo).
 */
export async function checkTransferEscalation(t: {
  id: string; status: string; lastActionAt: Date; escalationLevel: number; assetId: string;
}) {
  if (t.status !== "PENDING") return t.escalationLevel;
  const level = computeEscalationLevel(t.lastActionAt);
  if (level > t.escalationLevel) {
    await prisma.transferRequest.update({ where: { id: t.id }, data: { escalationLevel: level } });
    const targets = await prisma.user.findMany({
      where: { role: level >= 2 ? "ADMIN" : "DEPARTMENT_HEAD" },
      select: { id: true },
    });
    const asset = await prisma.asset.findUnique({ where: { id: t.assetId }, select: { tag: true, name: true } });
    for (const target of targets) {
      await notify(
        target.id,
        "Transfer request escalated",
        `Transfer for ${asset?.tag} (${asset?.name}) has been pending too long and was escalated to you.`,
        "ESCALATION"
      );
    }
  }
  return level;
}

export async function checkMaintenanceEscalation(m: {
  id: string; status: string; lastActionAt: Date; escalationLevel: number; assetId: string;
}) {
  if (m.status !== "PENDING") return m.escalationLevel;
  const level = computeEscalationLevel(m.lastActionAt);
  if (level > m.escalationLevel) {
    await prisma.maintenanceRequest.update({ where: { id: m.id }, data: { escalationLevel: level } });
    const targets = await prisma.user.findMany({
      where: { role: level >= 2 ? "ADMIN" : "DEPARTMENT_HEAD" },
      select: { id: true },
    });
    const asset = await prisma.asset.findUnique({ where: { id: m.assetId }, select: { tag: true, name: true } });
    for (const target of targets) {
      await notify(
        target.id,
        "Maintenance request escalated",
        `Maintenance request for ${asset?.tag} (${asset?.name}) has been pending too long and was escalated to you.`,
        "ESCALATION"
      );
    }
  }
  return level;
}
