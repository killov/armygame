import 'reflect-metadata';
import { DatabaseService } from '@/db/DatabaseService';
import { getCurrentUser } from '@/lib/session';
import { MestoRepository } from '@/repositories/MestoRepository';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
    const user = await getCurrentUser();
    if (!user) return new Response(null, { status: 401 });

    const id = Number((await params).id);
    if (!Number.isInteger(id) || id < 1 || id > 2_147_483_647) return new Response(null, { status: 400 });

    const city = await new MestoRepository(new DatabaseService()).mapCityDetail(id, user.id);
    if (!city) return new Response(null, { status: 404 });

    return Response.json(city, { headers: { 'Cache-Control': 'private, no-store' } });
}
