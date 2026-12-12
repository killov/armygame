import { DatabaseService } from '@/db/DatabaseService';
import { CHAT_ACCOUNT_HEADER, matchesRealtimeAccount } from '@/lib/game/realtime';
import { getCurrentUser } from '@/lib/session';

export async function GET(request: Request) {
    const user = await getCurrentUser();
    if (!user || !matchesRealtimeAccount(request.headers.get(CHAT_ACCOUNT_HEADER), user.id)) {
        return new Response(null, { status: 401 });
    }
    const query = new URL(request.url).searchParams.get('q')?.trim() ?? '';
    if (!query || query.length > 40) return new Response(null, { status: 400 });

    const players = await new DatabaseService().client.users.findMany({
        where: { id: { not: user.id }, jmeno: { contains: query } },
        orderBy: [{ jmeno: 'asc' }, { id: 'asc' }],
        select: { id: true, jmeno: true },
        take: 20,
    });
    return Response.json(players, { headers: { 'Cache-Control': 'private, no-store' } });
}
