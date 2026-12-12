import 'reflect-metadata';
import type { Prisma } from '@prisma/client';
import Link from 'next/link';
import { Tabulka } from '@/app/_components/ui/Tabulka';
import { DatabaseService } from '@/db/DatabaseService';
import { LANG } from '@/lib/game/lang';

export default async function StatistikaPage({ searchParams }: { searchParams: Promise<{ s?: string | string[] }> }) {
    const { s } = await searchParams;
    const staty = s === 'staty';
    const db = new DatabaseService().client;
    const query = {
        where: { poradi: { gt: 0 } },
        orderBy: [{ poradi: 'asc' }, { id: 'asc' }],
        select: { id: true, jmeno: true, poradi: true, mest: true, pop: true },
    } satisfies Prisma.usersFindManyArgs;
    const radky: (Prisma.usersGetPayload<{ select: typeof query.select }> & { clenu?: number })[] = staty
        ? await db.stat.findMany({ ...query, select: { ...query.select, clenu: true } })
        : await db.users.findMany(query);

    return (
        <>
            <h2>{LANG[58]}</h2>
            <nav aria-label="Žebříčky">
                <Link href="/game/statistika" aria-current={!staty ? 'page' : undefined}>{LANG[105]}</Link>
                {' · '}
                <Link href="/game/statistika?s=staty" aria-current={staty ? 'page' : undefined}>{LANG[106]}</Link>
            </nav>
            {radky.length === 0 ? <p>Žebříček zatím nemá žádné záznamy.</p> : (
                <Tabulka varianta="dorucene">
                    <thead>
                        <tr>
                            <th scope="col">{LANG[54]}</th>
                            <th scope="col">{LANG[55]}</th>
                            {staty && <th scope="col">{LANG[91]}</th>}
                            <th scope="col">{LANG[56]}</th>
                            <th scope="col">{LANG[57]}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {radky.map((radek) => (
                            <tr key={radek.id}>
                                <td>{radek.poradi}</td>
                                <td><Link href={staty ? `/game/stat?id=${radek.id}` : `/game/profil/${radek.id}`}>{radek.jmeno}</Link></td>
                                {staty && <td>{radek.clenu}</td>}
                                <td>{radek.mest}</td>
                                <td>{radek.pop}</td>
                            </tr>
                        ))}
                    </tbody>
                </Tabulka>
            )}
        </>
    );
}
