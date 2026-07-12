import crypto from "crypto";
import { prisma } from "./prisma";

const GENESIS_HASH = "0".repeat(64);

export type LedgerEventType =
  | "ALLOCATED"
  | "RETURNED"
  | "TRANSFERRED"
  | "MARKETPLACE_CLAIMED"
  | "AUDIT_FINDING"
  | "AUDIT_LOST"
  | "MAINTENANCE_APPROVED"
  | "MAINTENANCE_RESOLVED";

function computeHash(
  seq: number,
  eventType: string,
  assetId: string | null,
  actorUserId: string,
  payload: string,
  prevHash: string,
  createdAt: Date
): string {
  const data = `${seq}|${eventType}|${assetId ?? ""}|${actorUserId}|${payload}|${prevHash}|${createdAt.toISOString()}`;
  return crypto.createHash("sha256").update(data).digest("hex");
}

/**
 * Appends one entry to the tamper-evident custody ledger. Not run inside the
 * caller's Prisma transaction on purpose — the ledger's own sequencing
 * (fetch-last, then insert) is the source of truth for chain order, and it
 * must reflect exactly what committed to the domain tables beforehand.
 */
export async function appendLedgerEntry(
  eventType: LedgerEventType,
  actorUserId: string,
  payload: Record<string, unknown>,
  assetId?: string | null
) {
  const last = await prisma.ledgerEntry.findFirst({ orderBy: { seq: "desc" } });
  const seq = (last?.seq ?? 0) + 1;
  const prevHash = last?.hash ?? GENESIS_HASH;
  const createdAt = new Date();
  const payloadStr = JSON.stringify(payload);
  const hash = computeHash(seq, eventType, assetId ?? null, actorUserId, payloadStr, prevHash, createdAt);

  return prisma.ledgerEntry.create({
    data: { seq, eventType, assetId: assetId ?? null, actorUserId, payload: payloadStr, prevHash, hash, createdAt },
  });
}

export type VerifyResult = {
  valid: boolean;
  totalEntries: number;
  brokenAtSeq: number | null;
  reason: string | null;
};

/** Recomputes every hash from genesis and confirms the chain is unbroken. */
export async function verifyLedger(): Promise<VerifyResult> {
  const entries = await prisma.ledgerEntry.findMany({ orderBy: { seq: "asc" } });
  let expectedPrev = GENESIS_HASH;

  for (const e of entries) {
    if (e.prevHash !== expectedPrev) {
      return {
        valid: false,
        totalEntries: entries.length,
        brokenAtSeq: e.seq,
        reason: `Entry #${e.seq} does not link to the hash of the entry before it — the chain is broken here.`,
      };
    }
    const recomputed = computeHash(e.seq, e.eventType, e.assetId, e.actorUserId, e.payload, e.prevHash, e.createdAt);
    if (recomputed !== e.hash) {
      return {
        valid: false,
        totalEntries: entries.length,
        brokenAtSeq: e.seq,
        reason: `Entry #${e.seq}'s stored hash does not match its data — this event was altered after being recorded.`,
      };
    }
    expectedPrev = e.hash;
  }

  return { valid: true, totalEntries: entries.length, brokenAtSeq: null, reason: null };
}
