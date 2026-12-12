import type { akce, PrismaClient } from '@prisma/client';
import { cenaObchodu, DELKA_OBCHODU, OBCHOD, obchodnici, potrebniObchodnici, TYP_OBCHODU } from '../lib/game/obchod';
import { penize, type Suroviny } from '../lib/game/vzorce';
import { unixNow } from './engine';
import { stavSurovin, ulozSuroviny, zamkniMesta } from './engine/mesto';
import { vTransakci, type Tx } from './engine/transakce';
import { zamkniUcet } from './engine/ucty';

type CilPrepravy = { id: number } | { x: number; y: number };
type Pozadavek =
  | { druh: typeof OBCHOD.Prodej | typeof OBCHOD.Nakup; naklad: Suroviny }
  | { druh: typeof OBCHOD.Preprava; naklad: Suroviny; cil: CilPrepravy };

export type VysledekObchodu = { success: true } | { success: false; error: string };

const isInt32 = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n)
  && n >= -2_147_483_648 && n <= 2_147_483_647;

export function jeIdMesta(n: unknown): n is number {
  return isInt32(n) && n >= 0;
}

function radekNakladu(a: Pick<akce, 'surovina1' | 'surovina2' | 'surovina3' | 'surovina4'>): Suroviny {
  return [a.surovina1 ?? 0, a.surovina2 ?? 0, a.surovina3 ?? 0, a.surovina4 ?? 0];
}

export function dostupniObchodnici(uroven: number, obsazeno: number): number {
  return Math.max(0, obchodnici(uroven) - obsazeno);
}

export async function obchodniPrehled(tx: Tx, level: number, akceMesta: readonly akce[]) {
  const cesty = akceMesta.filter(a => a.typ === TYP_OBCHODU);
  const cile = cesty.filter(a => a.budova === OBCHOD.Preprava).map(a => a.cil);
  const mesta = cile.length ? await tx.mesto.findMany({
    where: { id: { in: cile } }, select: { id: true, jmeno: true },
  }) : [];
  const jmena = new Map(mesta.map(m => [m.id, m.jmeno]));
  return {
    obchodnici: obchodnici(level),
    volni: dostupniObchodnici(level, cesty.reduce((suma, a) => suma + (a.obchodniku ?? 0), 0)),
    transporty: cesty.flatMap(a => a.cas === null ? [] : [{
      id: a.id, cas: a.cas, budova: a.budova, obchodniku: a.obchodniku ?? 0, naklad: radekNakladu(a),
      cil: a.budova === OBCHOD.Preprava ? jmena.get(a.cil) ?? 'Neznámé město' : null,
    }]).sort((a, b) => a.cas - b.cas || a.id - b.id),
  };
}

export type ObchodniPrehled = Awaited<ReturnType<typeof obchodniPrehled>>;

async function najdiCil(prisma: PrismaClient, cil: CilPrepravy): Promise<number | null> {
  if ('id' in cil) return jeIdMesta(cil.id) ? cil.id : null;
  if (!isInt32(cil.x) || !isInt32(cil.y)) return null;
  const mesto = await prisma.mesto.findFirst({ where: { x: cil.x, y: cil.y }, select: { id: true } });
  return mesto?.id ?? null;
}

async function rezervovanySklad(tx: Tx, mesto: number): Promise<Suroviny> {
  const { _sum } = await tx.akce.aggregate({
    where: {
      typ: TYP_OBCHODU,
      OR: [
        { budova: OBCHOD.Preprava, cil: mesto },
        { mesto, OR: [{ budova: { notIn: [OBCHOD.Prodej, OBCHOD.Preprava] } }, { budova: null }] },
      ],
    },
    _sum: { surovina1: true, surovina2: true, surovina3: true, surovina4: true },
  });
  return radekNakladu(_sum);
}

export async function zaradObchod(
  prisma: PrismaClient, userId: number, mestoId: number, pozadavek: Pozadavek,
): Promise<VysledekObchodu> {
  if (!jeIdMesta(mestoId)) return { success: false, error: 'Město nenalezeno' };
  const { druh, naklad } = pozadavek;
  if (naklad.some(n => !isInt32(n) || n < 0)) return { success: false, error: 'Zadej celé nezáporné množství' };
  const celkem = naklad.reduce((sum, n) => sum + n, 0);
  if (!celkem) return { success: false, error: 'Zadej množství surovin' };
  const cilId = druh === OBCHOD.Preprava ? await najdiCil(prisma, pozadavek.cil) : mestoId;
  if (cilId === null) return { success: false, error: 'Cílové město nenalezeno' };
  if (druh === OBCHOD.Preprava && cilId === mestoId) return { success: false, error: 'Vyber jiné cílové město' };
  const potrebni = potrebniObchodnici(celkem);

  return vTransakci(prisma, async tx => {
    const mesta = await zamkniMesta(tx, cilId === mestoId ? [mestoId] : [mestoId, cilId]);
    const mesto = mesta.get(mestoId);
    if (!mesto || mesto.user !== userId) return { success: false, error: 'Nemáš přístup k tomuto městu' };
    if (!mesto.b9) return { success: false, error: 'Tržiště není postaveno' };
    const cil = mesta.get(cilId);
    if (!cil) return { success: false, error: 'Cílové město nenalezeno' };

    const now = unixNow();
    const konec = now + DELKA_OBCHODU;
    const casZasob = Math.max(now, mesto.suroviny_time);
    const zasoby = stavSurovin(mesto, casZasob);
    if (druh !== OBCHOD.Nakup && naklad.some((n, i) => n > 0 && n > zasoby[i])) {
      return { success: false, error: 'Nedostatek surovin' };
    }

    // Po zámcích měst vidíme i dříve zařazené obchody. Řádky akcí nezamykáme: worker je drží před městem.
    const obsazeno = await tx.akce.aggregate({
      where: { typ: TYP_OBCHODU, mesto: mestoId }, _sum: { obchodniku: true },
    });
    const volni = dostupniObchodnici(mesto.b9, obsazeno._sum.obchodniku ?? 0);
    if (!volni) return { success: false, error: 'Žádný volný obchodník' };
    if (potrebni > volni) return { success: false, error: 'Nedostatek obchodníků' };

    if (druh !== OBCHOD.Prodej) {
      const stavCile = stavSurovin(cil, konec);
      const naCeste = await rezervovanySklad(tx, cilId);
      if (naklad.some((n, i) => n > 0 && n + stavCile[i] + naCeste[i] > cil.sklad)) {
        return { success: false, error: druh === OBCHOD.Preprava ? 'Cílový sklad je plný' : 'Sklad je plný' };
      }
    }

    if (druh === OBCHOD.Nakup) {
      const ucet = await zamkniUcet(tx, userId);
      if (!ucet) return { success: false, error: 'Uživatel nenalezen' };
      const cena = cenaObchodu(druh, celkem);
      const zustatek = penize(ucet.penize, ucet.banka);
      if (cena > zustatek) return { success: false, error: 'Nedostatek peněz' };
      await tx.users.update({ where: { id: userId }, data: { penize: zustatek - cena } });
    } else {
      await ulozSuroviny(tx, mestoId, casZasob, [
        zasoby[0] - naklad[0], zasoby[1] - naklad[1], zasoby[2] - naklad[2], zasoby[3] - naklad[3],
      ]);
    }

    const [s1, s2, s3, s4] = druh === OBCHOD.Prodej ? [cenaObchodu(druh, celkem), 0, 0, 0] : naklad;
    await tx.akce.create({ data: {
      user: userId, mesto: mestoId, cil: cilId, typ: TYP_OBCHODU, budova: druh,
      delka: DELKA_OBCHODU, cas: konec, dokonceni: konec, typ_jednotky: 0, obchodniku: potrebni,
      surovina1: s1, surovina2: s2, surovina3: s3, surovina4: s4,
      j1: 0, j2: 0, j3: 0, j4: 0, j5: 0, j6: 0, j7: 0, j8: 0,
    } });
    return { success: true };
  });
}
