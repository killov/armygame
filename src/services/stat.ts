import type { PrismaClient, stat, users } from '@prisma/client';
import { LANG } from '@/lib/game/lang';
import { spocitejMapuStatu } from '@/lib/game/mapaStatu';
import { dosahneNaHranici, pravaStatu } from '@/lib/game/stat';
import { vTransakci, type Tx } from './engine/transakce';
import { naplanujUlohu, ULOHA } from './engine/ulohy';

export type AkceStatu =
    | { typ: 'zalozit'; jmeno: string }
    | { typ: 'pozvat'; jmeno: string }
    | { typ: 'prijmout'; id: number }
    | { typ: 'odmitnout'; id: number }
    | { typ: 'zrusit'; id: number }
    | { typ: 'opustit' };

type Hrac = Pick<users, 'id' | 'stat' | 'sp_all'>;
type Clenstvi = Pick<users, 'stat' | 'statjmeno' | 'sp_all'>;

const BEZ_PRAV = 'K této akci nemáš oprávnění.';
const POZVANKA_NENALEZENA = 'Pozvánka už není dostupná.';
const STAT_NENALEZEN = 'Stát už není dostupný.';

export async function nactiStat(prisma: PrismaClient, id: number) {
    const [stat, clenove] = await Promise.all([
        prisma.stat.findUnique({ where: { id } }),
        prisma.users.findMany({
            where: { stat: id },
            select: { id: true, jmeno: true, mest: true, pop: true, sp_all: true },
            orderBy: [{ pop: 'desc' }, { id: 'asc' }],
        }),
    ]);
    return stat && clenove.length ? { ...stat, clenove } : null;
}

export async function prijatePozvanky(prisma: PrismaClient, user: number) {
    const pozvanky = await prisma.stat_pozvanky.findMany({
        where: { user }, select: { id: true, stat: true }, orderBy: { id: 'asc' },
    });
    if (!pozvanky.length) return [];

    const idStatu = [...new Set(pozvanky.map(({ stat }) => stat))];
    const [staty, clenskeStaty] = await Promise.all([
        prisma.stat.findMany({ where: { id: { in: idStatu } }, select: { id: true, jmeno: true } }),
        prisma.users.findMany({ where: { stat: { in: idStatu } }, select: { stat: true }, distinct: ['stat'] }),
    ]);
    const aktivni = new Set(clenskeStaty.map(({ stat }) => stat));
    const jmena = new Map(staty.filter(({ id }) => aktivni.has(id)).map(({ id, jmeno }) => [id, jmeno]));
    return pozvanky.flatMap((pozvanka) => {
        const jmeno = jmena.get(pozvanka.stat);
        return jmeno === undefined ? [] : [{ ...pozvanka, jmeno }];
    });
}

export function odeslanePozvanky(prisma: PrismaClient, stat: number) {
    return prisma.stat_pozvanky.findMany({
        where: { stat }, select: { id: true, userjmeno: true }, orderBy: { id: 'asc' },
    });
}

async function zmenClenstvi(tx: Tx, user: number, data: Clenstvi) {
    await tx.users.update({ where: { id: user }, data });
    await tx.mesto.updateMany({ where: { user }, data: { stat: data.stat, statjmeno: data.statjmeno } });
    await naplanujUlohu(tx, ULOHA.Mapa);
    await naplanujUlohu(tx, ULOHA.Statistika);
}

async function zamkniStat(tx: Tx, id: number) {
    const [stat] = await tx.$queryRaw<Pick<stat, 'id' | 'jmeno'>[]>`
        SELECT id, jmeno FROM stat WHERE id = ${id} FOR UPDATE`;
    return stat;
}

async function zaloz(tx: Tx, hrac: Hrac, jmeno: string): Promise<string | null> {
    const stat = await tx.stat.create({ data: { jmeno, clenu: 1, pop: 0, poradi: 0 } });
    await zmenClenstvi(tx, hrac.id, { stat: stat.id, statjmeno: stat.jmeno, sp_all: 1 });
    return null;
}

async function pozvi(tx: Tx, stat: Pick<stat, 'id' | 'jmeno'>, jmeno: string): Promise<string | null> {
    const cil = await tx.users.findFirst({ where: { jmeno }, select: { id: true, jmeno: true, stat: true } });
    if (!cil) return LANG[97];
    if (cil.stat === stat.id) return LANG[100];
    if (await tx.stat_pozvanky.findFirst({ where: { stat: stat.id, user: cil.id }, select: { id: true } })) return LANG[98];

    const [mestaHrace, mestaMapy] = await Promise.all([
        tx.mesto.findMany({ where: { user: cil.id }, select: { x: true, y: true } }),
        tx.mesto.findMany({
            where: { typ: 1 },
            select: { x: true, y: true, stat: true, populace: true },
            orderBy: { id: 'asc' },
        }),
    ]);
    // Worker zveřejní hranice asynchronně. Vzdálenost se řídí současným členstvím měst.
    if (!dosahneNaHranici(mestaHrace, spocitejMapuStatu(mestaMapy), stat.id)) return LANG[99];

    await tx.stat_pozvanky.create({
        data: { stat: stat.id, statjmeno: stat.jmeno, user: cil.id, userjmeno: cil.jmeno },
    });
    return null;
}

async function prijmi(tx: Tx, hrac: Hrac, id: number): Promise<string | null> {
    const pozvanka = await tx.stat_pozvanky.findFirst({ where: { id, user: hrac.id }, select: { stat: true } });
    if (!pozvanka) return POZVANKA_NENALEZENA;
    const stat = await zamkniStat(tx, pozvanka.stat);
    if (!stat || !(await tx.users.findFirst({ where: { stat: stat.id }, select: { id: true } }))) {
        return STAT_NENALEZEN;
    }

    const { count } = await tx.stat_pozvanky.deleteMany({ where: { id, stat: stat.id, user: hrac.id } });
    if (count === 0) return POZVANKA_NENALEZENA;
    await zmenClenstvi(tx, hrac.id, { stat: stat.id, statjmeno: stat.jmeno, sp_all: 0 });
    return null;
}

async function opust(tx: Tx, hrac: Hrac): Promise<string | null> {
    await zamkniStat(tx, hrac.stat);
    await zmenClenstvi(tx, hrac.id, { stat: 0, statjmeno: '', sp_all: 0 });
    if (!(await tx.users.findFirst({ where: { stat: hrac.stat }, select: { id: true } }))) {
        await tx.stat_pozvanky.deleteMany({ where: { stat: hrac.stat } });
    }
    return null;
}

export function provedAkciStatu(prisma: PrismaClient, userId: number, akce: AkceStatu): Promise<string | null> {
    return vTransakci(prisma, async (tx) => {
        // Změny členství stejného hráče i změny téhož státu musí probíhat po jedné.
        const [hrac] = await tx.$queryRaw<Hrac[]>`
            SELECT id, stat, sp_all FROM users WHERE id = ${userId} FOR UPDATE`;
        if (!hrac) return BEZ_PRAV;
        const prava = pravaStatu(hrac, hrac.stat);

        switch (akce.typ) {
            case 'zalozit':
                return prava.zalozit ? zaloz(tx, hrac, akce.jmeno) : BEZ_PRAV;
            case 'prijmout':
                return prava.prijmout ? prijmi(tx, hrac, akce.id) : BEZ_PRAV;
            case 'odmitnout': {
                const { count } = await tx.stat_pozvanky.deleteMany({ where: { id: akce.id, user: hrac.id } });
                return count ? null : POZVANKA_NENALEZENA;
            }
            case 'pozvat':
            case 'zrusit': {
                if (!prava.spravovatPozvanky) return BEZ_PRAV;
                const stat = await zamkniStat(tx, hrac.stat);
                if (!stat) return STAT_NENALEZEN;
                if (akce.typ === 'pozvat') return pozvi(tx, stat, akce.jmeno);
                const { count } = await tx.stat_pozvanky.deleteMany({ where: { id: akce.id, stat: stat.id } });
                return count ? null : POZVANKA_NENALEZENA;
            }
            case 'opustit':
                return prava.opustit ? opust(tx, hrac) : BEZ_PRAV;
        }
    });
}
