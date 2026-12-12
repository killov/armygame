import 'reflect-metadata';
import { DatabaseService } from '@/db/DatabaseService';
import { parseBlockQuery } from '@/lib/game/mapBlocks';
import { getCurrentUser } from '@/lib/session';
import { MapaRepository } from '@/repositories/MapaRepository';

export async function POST(request: Request) {
    if (!await getCurrentUser()) return new Response(null, { status: 401 });

    const blocks = parseBlockQuery(await request.json().catch(() => null));
    if (!blocks) return new Response(null, { status: 400 });

    const changed = await new MapaRepository(new DatabaseService()).changedBlocks(blocks);
    return Response.json(changed, { headers: { 'Cache-Control': 'private, no-store' } });
}
