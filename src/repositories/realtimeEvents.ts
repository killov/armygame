import type { Prisma, PrismaClient } from '@prisma/client';
import type { RealtimeEvents } from '../lib/game/realtime';

type PrivateEvent = {
    [Kind in 'chat' | 'akce_done']: { userId: number; kind: Kind; data: RealtimeEvents[Kind] }
}['chat' | 'akce_done'];

const CURSOR = { id: 1 };
const RETENTION_MS = 24 * 60 * 60 * 1000;

/** Poslední zápis transakce. Zámek počítadla řadí události podle commitu, kdy je klient uvidí. */
export async function publishRealtime(tx: Prisma.TransactionClient, events: PrivateEvent[]) {
    if (events.length === 0) return;
    const { seq } = await tx.realtime_cursor.update({
        where: CURSOR,
        data: { seq: { increment: events.length } },
        select: { seq: true },
    });
    const first = seq - BigInt(events.length) + BigInt(1);
    await tx.realtime_event.createMany({
        data: events.map((event, index) => ({ ...event, id: first + BigInt(index) })),
    });
}

export async function realtimeCursor(db: PrismaClient) {
    const { seq } = await db.realtime_cursor.findUniqueOrThrow({ where: CURSOR, select: { seq: true } });
    return seq;
}

export async function pruneRealtime(db: PrismaClient) {
    await db.realtime_event.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - RETENTION_MS) } } });
}
