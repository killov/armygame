import { DatabaseService } from '@/db/DatabaseService';
import { CHAT_ACCOUNT_HEADER, MAX_CHAT_LENGTH, matchesRealtimeAccount } from '@/lib/game/realtime';
import { getCurrentUser } from '@/lib/session';
import { publishRealtime } from '@/repositories/realtimeEvents';
import { vTransakci } from '@/services/engine/transakce';

const PAGE_SIZE = 20;
const headers = { 'Cache-Control': 'private, no-store' };
const playerSelect = { id: true, jmeno: true } as const;

function parseId(value: string) {
    const id = Number(value);
    return /^\d+$/.test(value) && id > 0 && id <= 2_147_483_647 ? id : null;
}

export async function GET(request: Request, { params }: RouteContext<'/api/chat/[peerId]'>) {
    const user = await getCurrentUser();
    if (!user || !matchesRealtimeAccount(request.headers.get(CHAT_ACCOUNT_HEADER), user.id)) {
        return new Response(null, { status: 401 });
    }
    const peer = parseId((await params).peerId);
    const before = new URL(request.url).searchParams.get('before');
    const cursor = before === null ? null : parseId(before);
    if (!peer || peer === user.id || (before !== null && cursor === null)) {
        return new Response(null, { status: 400 });
    }

    const db = new DatabaseService().client;
    const player = await db.users.findUnique({ where: { id: peer }, select: playerSelect });
    if (!player) return new Response(null, { status: 404 });
    const messages = await db.chat.findMany({
        where: {
            OR: [{ u1: user.id, u2: peer }, { u1: peer, u2: user.id }],
            ...(cursor === null ? {} : { id: { lt: cursor } }),
        },
        orderBy: { id: 'desc' },
        take: PAGE_SIZE + 1,
    });
    const hasMore = messages.length > PAGE_SIZE;
    if (hasMore) messages.pop();
    messages.reverse();
    return Response.json({ player, messages, before: hasMore ? messages[0].id : null }, { headers });
}

export async function POST(request: Request, { params }: RouteContext<'/api/chat/[peerId]'>) {
    const user = await getCurrentUser();
    if (!user || !matchesRealtimeAccount(request.headers.get(CHAT_ACCOUNT_HEADER), user.id)) {
        return new Response(null, { status: 401 });
    }
    const peer = parseId((await params).peerId);
    if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
        return new Response(null, { status: 415 });
    }
    const body = await request.json().catch(() => null);
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    if (!peer || peer === user.id || !text || [...text].length > MAX_CHAT_LENGTH) {
        return new Response(null, { status: 400 });
    }

    const db = new DatabaseService().client;
    const message = await vTransakci(db, async (tx) => {
        const player = await tx.users.findUnique({ where: { id: peer }, select: playerSelect });
        if (!player) return null;
        const message = await tx.chat.create({
            data: { u1: user.id, u2: player.id, text, time: Math.floor(Date.now() / 1000) },
        });
        await publishRealtime(tx, [
            { userId: user.id, kind: 'chat', data: { player, message } },
            { userId: player.id, kind: 'chat', data: { player: { id: user.id, jmeno: user.jmeno }, message } },
        ]);
        return message;
    });
    if (!message) return new Response(null, { status: 404 });
    return Response.json(message, { status: 201, headers });
}
