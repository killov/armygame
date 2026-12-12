import { setTimeout as sleep } from 'node:timers/promises';
import type { PrismaClient } from '@prisma/client';
import { DatabaseService } from '@/db/DatabaseService';
import { blockKey } from '@/lib/game/mapBlocks';
import { matchesRealtimeAccount } from '@/lib/game/realtime';
import { getCurrentUser } from '@/lib/session';
import { realtimeCursor } from '@/repositories/realtimeEvents';

const POLL_MS = 750;
const HEARTBEAT_MS = 15_000;
const STREAM_MS = 120_000;
const BATCH_SIZE = 100;
const encoder = new TextEncoder();

function readMapVersions(db: PrismaClient) {
    return db.mapa_bloky.findMany({ select: { x: true, y: true, verze: true } }).then((rows) =>
        new Map(rows.map((row) => [blockKey(row), row])),
    );
}

// Společná cache dotazu pro všechna SSE připojení v procesu. Každá instance čte tutéž DB.
let mapSnapshot: { expires: number; versions: ReturnType<typeof readMapVersions> } | undefined;
let lastVersions: Awaited<ReturnType<typeof readMapVersions>> | undefined;

function mapVersions(db: PrismaClient) {
    if (mapSnapshot && mapSnapshot.expires > Date.now()) return mapSnapshot.versions;
    const versions = readMapVersions(db).then(
        (current) => {
            if (!lastVersions || current.size !== lastVersions.size ||
                [...current].some(([key, { verze }]) => lastVersions?.get(key)?.verze !== verze)) {
                lastVersions = current;
            }
            mapSnapshot = { expires: Date.now() + POLL_MS, versions };
            return lastVersions;
        },
        (error) => {
            mapSnapshot = undefined;
            throw error;
        },
    );
    mapSnapshot = { expires: Infinity, versions };
    return versions;
}

function readCursor(value: string | null) {
    return value !== null && /^\d{1,19}$/.test(value) ? BigInt(value) : null;
}

export async function GET(request: Request) {
    const user = await getCurrentUser();
    const params = new URL(request.url).searchParams;
    if (!user || !matchesRealtimeAccount(params.get('user'), user.id)) return new Response(null, { status: 401 });
    const userId = user.id;

    const db = new DatabaseService().client;
    const latest = await realtimeCursor(db);
    const requested = readCursor(request.headers.get('Last-Event-ID') ?? params.get('after'));
    const first = requested === null || requested >= latest ? null : await db.realtime_event.findFirst({
        orderBy: { id: 'asc' }, select: { id: true },
    });
    let cursor = requested !== null && requested <= latest ? requested : latest;
    const historyReset = requested !== null && (
        requested > latest || (first ? requested + BigInt(1) < first.id : requested < latest)
    );

    const abort = new AbortController();
    const stop = () => abort.abort();
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
        start(controller) {
            void pump(controller);
        },
        cancel() {
            cancelled = true;
            stop();
        },
    });

    async function pump(controller: ReadableStreamDefaultController<Uint8Array>) {
        request.signal.addEventListener('abort', stop, { once: true });
        if (request.signal.aborted) stop();
        const send = (kind: string, data: unknown, id?: bigint) => {
            if (abort.signal.aborted) return;
            const eventId = id === undefined ? '' : `id: ${id}\n`;
            controller.enqueue(encoder.encode(`${eventId}event: ${kind}\ndata: ${JSON.stringify(data)}\n\n`));
        };
        // Pravidelný reconnect znovu ověří platnost session.
        const ends = Date.now() + STREAM_MS;
        let heartbeat = Date.now() + HEARTBEAT_MS;
        try {
            let previousMap = await mapVersions(db);
            if (abort.signal.aborted) return;
            controller.enqueue(encoder.encode('retry: 1000\n\n'));
            send('ready', { historyReset }, cursor);
            while (!abort.signal.aborted && Date.now() < ends) {
                if ((controller.desiredSize ?? 0) <= 0) {
                    await sleep(POLL_MS, undefined, { signal: abort.signal });
                    continue;
                }
                const [watermark, currentMap] = await Promise.all([
                    realtimeCursor(db),
                    mapVersions(db),
                ]);
                const events = watermark > cursor ? await db.realtime_event.findMany({
                    where: { userId, id: { gt: cursor, lte: watermark } },
                    orderBy: { id: 'asc' },
                    take: BATCH_SIZE,
                    select: { id: true, kind: true, data: true },
                }) : [];
                for (const event of events) {
                    send(event.kind, event.data, event.id);
                    cursor = event.id;
                }
                // Záznamy do watermarku už byly commitnuté před dotazem. Po vyčerpání dávky
                // může klient přeskočit id, která v tomto rozsahu patří jiným hráčům.
                if (events.length < BATCH_SIZE && watermark > cursor) {
                    send('checkpoint', {}, watermark);
                    cursor = watermark;
                }
                if (currentMap !== previousMap) {
                    const blocks = [...currentMap].flatMap(([key, { x, y, verze }]) =>
                        previousMap.get(key)?.verze === verze ? [] : [{ x, y }],
                    );
                    previousMap = currentMap;
                    if (blocks.length) send('mapa_refresh', { blocks });
                }
                if (!abort.signal.aborted && Date.now() >= heartbeat) {
                    controller.enqueue(encoder.encode(': heartbeat\n\n'));
                    heartbeat = Date.now() + HEARTBEAT_MS;
                }
                if (events.length < BATCH_SIZE) await sleep(POLL_MS, undefined, { signal: abort.signal });
            }
        } catch (error) {
            if (!abort.signal.aborted) console.error('realtime: stream interrupted', error);
        } finally {
            request.signal.removeEventListener('abort', stop);
            if (!cancelled) controller.close();
        }
    }

    return new Response(stream, {
        headers: {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'private, no-cache, no-store, no-transform',
            'X-Accel-Buffering': 'no',
        },
    });
}
