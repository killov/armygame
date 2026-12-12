import 'reflect-metadata';
import { notFound } from 'next/navigation';
import { DatabaseService } from '@/db/DatabaseService';
import { getAktualniMesto } from '@/lib/game/aktualniMesto';
import { Profil } from '../Profil';

export default async function ProfilHracePage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const hracId = Number(id);
    if (!/^\d+$/.test(id) || hracId < 1 || hracId > 2_147_483_647) notFound();

    const { user, mesta: vlastniMesta } = await getAktualniMesto();
    if (user.id === hracId) return <Profil hrac={user} mesta={vlastniMesta} vlastni={user} />;

    const db = new DatabaseService().client;
    const hrac = await db.users.findUnique({
        where: { id: hracId },
        select: { id: true, jmeno: true, pop: true, mest: true, poradi: true, stat: true, statjmeno: true, profil: true },
    });
    if (!hrac) notFound();
    const mesta = await db.mesto.findMany({
        where: { user: hrac.id },
        orderBy: { id: 'asc' },
        select: { id: true, jmeno: true, x: true, y: true, populace: true },
    });
    return <Profil hrac={hrac} mesta={mesta} />;
}
