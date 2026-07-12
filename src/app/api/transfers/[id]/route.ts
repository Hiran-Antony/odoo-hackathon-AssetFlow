import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireUser, isErrorResponse } from '@/lib/auth';
import { logActivity, notify } from '@/lib/services';

const schema = z.object({
  action: z.enum(['APPROVED', 'REJECTED', 'COUNTER_OFFER']),
  counterOfferDate: z.string().optional(),
  notes: z.string().optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const user = requireUser(['ADMIN', 'ASSET_MANAGER', 'DEPARTMENT_HEAD']);
  if (isErrorResponse(user)) return user;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'action must be APPROVED, REJECTED, or COUNTER_OFFER' }, { status: 400 });

  const transfer = await prisma.transferRequest.findUnique({
    where: { id: params.id },
    include: { asset: true },
  });
  if (!transfer) return NextResponse.json({ error: 'Transfer not found' }, { status: 404 });
  if (!['PENDING', 'COUNTER_OFFERED'].includes(transfer.status)) return NextResponse.json({ error: 'Transfer already resolved' }, { status: 400 });

  if (parsed.data.action === 'COUNTER_OFFER') {
    if (!parsed.data.counterOfferDate) return NextResponse.json({ error: 'counterOfferDate required for counter-offer' }, { status: 400 });
    await prisma.transferRequest.update({
      where: { id: transfer.id },
      data: { status: 'COUNTER_OFFERED', counterOfferDate: new Date(parsed.data.counterOfferDate), notes: parsed.data.notes ?? null },
    });
    await notify(transfer.toUserId, 'Counter-offer received', `Your transfer request for ${transfer.asset.tag} has a counter-offer: suggested return date is ${new Date(parsed.data.counterOfferDate).toLocaleDateString()}.`, 'TRANSFER');
    await logActivity(user.id, `Counter-offered transfer of ${transfer.asset.tag} — suggested ${parsed.data.counterOfferDate}`, transfer.assetId);
    return NextResponse.json({ ok: true, status: 'COUNTER_OFFERED' });
  }

  if (parsed.data.action === 'REJECTED') {
    await prisma.transferRequest.update({
      where: { id: transfer.id },
      data: { status: 'REJECTED', approvedBy: user.id, resolvedAt: new Date() },
    });
    // Promote next in queue if any
    const nextQueued = await prisma.transferRequest.findFirst({
      where: { assetId: transfer.assetId, status: 'QUEUED' },
      orderBy: { queuePosition: 'asc' },
    });
    if (nextQueued) {
      await prisma.transferRequest.update({ where: { id: nextQueued.id }, data: { status: 'PENDING', queuePosition: null } });
      await notify(nextQueued.toUserId, 'Transfer queue update', `Your request for ${transfer.asset.tag} is now first in queue and pending approval.`, 'TRANSFER');
    }
    await notify(transfer.toUserId, 'Transfer rejected', `Your request for ${transfer.asset.tag} was rejected.`, 'TRANSFER');
    await logActivity(user.id, `Rejected transfer of ${transfer.asset.tag}`, transfer.assetId);
    return NextResponse.json({ ok: true, status: 'REJECTED' });
  }

  // APPROVED
  const activeAlloc = await prisma.allocation.findFirst({
    where: { assetId: transfer.assetId, status: 'ACTIVE' },
  });
  await prisma.$transaction([
    ...(activeAlloc
      ? [prisma.allocation.update({ where: { id: activeAlloc.id }, data: { status: 'TRANSFERRED', returnedAt: new Date() } })]
      : []),
    prisma.allocation.create({ data: { assetId: transfer.assetId, userId: transfer.toUserId } }),
    prisma.asset.update({ where: { id: transfer.assetId }, data: { status: 'ALLOCATED' } }),
    prisma.transferRequest.update({
      where: { id: transfer.id },
      data: { status: 'APPROVED', approvedBy: user.id, resolvedAt: new Date() },
    }),
  ]);

  // Reject remaining queued requests
  const queuedRequests = await prisma.transferRequest.findMany({
    where: { assetId: transfer.assetId, status: 'QUEUED' },
  });
  for (const q of queuedRequests) {
    await prisma.transferRequest.update({ where: { id: q.id }, data: { status: 'REJECTED', resolvedAt: new Date() } });
    await notify(q.toUserId, 'Transfer request cancelled', `Your queued request for ${transfer.asset.tag} was cancelled — the asset has been transferred to another user.`, 'TRANSFER');
  }

  const names = await prisma.user.findMany({
    where: { id: { in: [transfer.fromUserId, transfer.toUserId] } },
    select: { id: true, name: true },
  });
  const byId = Object.fromEntries(names.map((n) => [n.id, n.name]));
  await notify(transfer.toUserId, 'Transfer approved', `${transfer.asset.tag} (${transfer.asset.name}) is now in your custody.`, 'TRANSFER');
  await notify(transfer.fromUserId, 'Asset transferred', `${transfer.asset.tag} has been transferred to ${byId[transfer.toUserId]}.`, 'TRANSFER');
  await logActivity(user.id, `Approved transfer of ${transfer.asset.tag}: ${byId[transfer.fromUserId]} → ${byId[transfer.toUserId]}`, transfer.assetId);
  return NextResponse.json({ ok: true, status: 'APPROVED' });
}
