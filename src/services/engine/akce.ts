// Port inc/akce.php: provede akce s `cas <= now` v pořadí podle času, každou v samostatné transakci.
import { Prisma, type akce, type PrismaClient } from '@prisma/client';
import { TYP_POHYBU } from '../../lib/armyData';
import { OBCHOD, TYP_OBCHODU } from '../../lib/game/obchod';
import { banka, BUDOVA_IDS, JEDNOTKA_IDS, penize, VYZKUM_IDS } from '../../lib/game/vzorce';
import { publishRealtime } from '../../repositories/realtimeEvents';
import { dorucUtok } from './bitva';
import { surovinyPricti, surovinyRefresh, zamkniMesta, zamkniMesto } from './mesto';
import { vTransakci, type Tx } from './transakce';
import { zamkniUcet } from './ucty';
import { naplanujUlohu, ULOHA } from './ulohy';

/** akce.typ */
const AKCE = { Stavba: 1, VyzkumHrace: 2, Obchod: TYP_OBCHODU, VyzkumJednotky: 4, Vycvik: 5, Pohyb: 6 } as const;
const DOKONCENI: Record<number, string> = {
  [AKCE.Stavba]: 'Stavba dokončena.',
  [AKCE.VyzkumHrace]: 'Výzkum dokončen.',
  [AKCE.Obchod]: 'Obchod dokončen.',
  [AKCE.VyzkumJednotky]: 'Výzkum jednotky dokončen.',
  [AKCE.Vycvik]: 'Výcvik dokončen.',
  [AKCE.Pohyb]: 'Pohyb jednotek dokončen.',
};
const TYPY_POHYBU = Prisma.join(Object.values(TYP_POHYBU));
// Starší útoky měly v cas odchod, zatímco dokonceni vždy znamenalo příchod.
const casAkce = Prisma.sql`CASE WHEN a.typ = ${AKCE.Pohyb} AND a.typ_jednotky = ${TYP_POHYBU.Utok}
  THEN COALESCE(NULLIF(a.dokonceni, 0), a.cas) ELSE a.cas END`;
const casPredchozihoPohybu = Prisma.sql`CASE WHEN pred.typ_jednotky = ${TYP_POHYBU.Utok}
  THEN COALESCE(NULLIF(pred.dokonceni, 0), pred.cas) ELSE pred.cas END`;

/** WHERE vylučuje NULL, takže splatná akce má čas události vždy. */
type SplatnaAkce = akce & { cas: number };

/** Akce, kterou nejde provést nikdy (neznámý typ, id mimo rozsah) — jediná, kterou engine zahodí. */
class VadnaAkceError extends Error {
  constructor(
    readonly akce: SplatnaAkce,
    duvod: string,
  ) {
    super(duvod);
    this.name = 'VadnaAkceError';
  }
}

/**
 * Provede všechny splatné akce a vrátí jejich počet. Akce se bere přes FOR UPDATE SKIP LOCKED
 * a maže se ve stejné transakci, ve které se provede — souběžné workery (daemon i doháněcí
 * request hráče) si akce rozeberou a každou provede právě jeden.
 */
export async function zpracujAkce(prisma: PrismaClient, now: number): Promise<number> {
  let pocet = 0;
  for (;;) {
    try {
      const provedena = await vTransakci(prisma, async (tx) => {
        // Předchůdce ve stejném městě musí být vidět i během jeho dokončování jiným workerem.
        // Obyčejné čtení v poddotazu vidí poslední commit a chrání pořadí při SKIP LOCKED.
        const [a] = await tx.$queryRaw<(akce & { cas_udalosti: number })[]>`
          SELECT a.*, ${casAkce} AS cas_udalosti FROM akce a
          WHERE ${casAkce} <= ${now} AND (a.typ <> ${AKCE.Pohyb} OR a.typ_jednotky IN (${TYPY_POHYBU}))
            AND (a.typ NOT IN (${AKCE.VyzkumJednotky}, ${AKCE.Vycvik}) OR NOT EXISTS (
              SELECT 1 FROM akce pred
              WHERE pred.mesto = a.mesto AND pred.typ IN (${AKCE.VyzkumJednotky}, ${AKCE.Vycvik})
                AND (pred.cas < a.cas OR (pred.cas = a.cas AND pred.id < a.id))
            ))
            AND (a.typ <> ${AKCE.Pohyb} OR NOT EXISTS (
              SELECT 1 FROM akce pred
              WHERE pred.typ = ${AKCE.Pohyb} AND pred.typ_jednotky IN (${TYPY_POHYBU})
                AND (pred.mesto IN (a.mesto, a.cil) OR pred.cil IN (a.mesto, a.cil))
                AND (${casPredchozihoPohybu} < ${casAkce}
                  OR (${casPredchozihoPohybu} = ${casAkce} AND pred.id < a.id))
            ))
          ORDER BY cas_udalosti, a.id
          LIMIT 1
          FOR UPDATE SKIP LOCKED`;
        if (a) {
          const { cas_udalosti, ...akce } = a;
          await proved(tx, { ...akce, cas: cas_udalosti });
        }
        return a !== undefined;
      });
      if (!provedena) return pocet;
      pocet++;
    } catch (err) {
      // Přechodné chyby (timeout transakce, spadlé spojení) akci nechají ve frontě pro další průchod.
      if (!(err instanceof VadnaAkceError)) throw err;
      await zahodVadnouAkci(prisma, err);
    }
  }
}

/**
 * Vadná akce by jinak zůstala první ve frontě a zablokovala všechny další. Předloha akce mazala
 * před zpracováním, takže i tam se taková akce zahodila.
 */
async function zahodVadnouAkci(prisma: PrismaClient, err: VadnaAkceError): Promise<void> {
  console.error(`engine: akci ${err.akce.id} nejde provést (${err.message}), zahazuji ji`, err.akce);
  await prisma.akce.deleteMany({ where: { id: err.akce.id } });
}

async function proved(tx: Tx, a: SplatnaAkce): Promise<void> {
  if (a.typ === null) throw new VadnaAkceError(a, 'chybí typ akce');
  // Předloha akci maže před provedením — přepočet spotřeby už pohyb na cestě nesmí započítat.
  await tx.akce.delete({ where: { id: a.id } });
  const hraci = await vykonej(tx, a);
  const text = DOKONCENI[a.typ];
  await publishRealtime(tx, [...new Set(hraci)].map((userId) => ({ userId, kind: 'akce_done', data: { text } })));
}

async function vykonej(tx: Tx, a: SplatnaAkce): Promise<number[]> {
  switch (a.typ) {
    case AKCE.Stavba:
      return dokonciStavbu(tx, a);
    case AKCE.VyzkumHrace:
      return dokonciVyzkumHrace(tx, a);
    case AKCE.Obchod:
      return dorucObchod(tx, a);
    case AKCE.VyzkumJednotky:
      return dokonciVyzkumJednotky(tx, a);
    case AKCE.Vycvik:
      return vycvicKus(tx, a);
    case AKCE.Pohyb:
      if (a.typ_jednotky === TYP_POHYBU.Utok) return dorucUtok(tx, a, a.cas);
      return dorucPodporu(tx, a);
    default:
      throw new VadnaAkceError(a, `neznámý typ akce ${a.typ}`);
  }
}

function platneId<T extends number>(ids: readonly T[], a: SplatnaAkce, id: number | null, co: string): T {
  const platne = ids.find((i) => i === id);
  if (platne === undefined) throw new VadnaAkceError(a, `neplatné id ${co}: ${id}`);
  return platne;
}

async function dokonciStavbu(tx: Tx, a: SplatnaAkce): Promise<number[]> {
  const budova = platneId(BUDOVA_IDS, a, a.budova, 'budovy');
  const m = await zamkniMesto(tx, a.mesto);
  if (!m) return [];
  const data: Prisma.mestoUpdateInput = {};
  data[`b${budova}`] = m[`b${budova}`] += 1;
  await tx.mesto.update({ where: { id: m.id }, data });
  await surovinyRefresh(tx, m, a.cas);
  await naplanujUlohu(tx, ULOHA.Statistika);
  if (budova === 8) await obnovBanku(tx, m.user);
  return [m.user];
}

/** User::refresh — kapacita banky je součet bank všech měst hráče; peníze nad ni propadnou. */
async function obnovBanku(tx: Tx, userId: number): Promise<void> {
  const u = await zamkniUcet(tx, userId);
  if (!u) return;
  const mesta = await tx.mesto.findMany({ where: { user: userId }, select: { b8: true } });
  const kapacita = mesta.reduce((sum, m) => sum + banka(m.b8), 0);
  await tx.users.update({
    where: { id: userId },
    data: { banka: kapacita, penize: penize(penize(u.penize, u.banka), kapacita) },
  });
}

async function dokonciVyzkumHrace(tx: Tx, a: SplatnaAkce): Promise<number[]> {
  const vyzkum = platneId(VYZKUM_IDS, a, a.budova, 'výzkumu');
  if (a.user === null) return [];
  const data: Prisma.usersUpdateManyMutationInput = {};
  data[`v${vyzkum}`] = { increment: 1 };
  const { count } = await tx.users.updateMany({ where: { id: a.user }, data });
  return count ? [a.user] : [];
}

async function dorucObchod(tx: Tx, a: SplatnaAkce): Promise<number[]> {
  if (a.mesto === null) return [];
  if (a.budova !== OBCHOD.Prodej) {
    // Staré nákupy mají cil = 0 bez ohledu na id města.
    const cil = a.budova === OBCHOD.Preprava ? a.cil : a.mesto;
    await surovinyPricti(tx, cil, [a.surovina1 ?? 0, a.surovina2 ?? 0, a.surovina3 ?? 0, a.surovina4 ?? 0]);
    const mesto = await tx.mesto.findUnique({ where: { id: cil }, select: { user: true } });
    return mesto ? [mesto.user, ...(a.user ? [a.user] : [])] : [];
  }
  const userId = a.user || (await tx.mesto.findUnique({ where: { id: a.mesto }, select: { user: true } }))?.user;
  if (!userId) return [];
  const ucet = await zamkniUcet(tx, userId);
  if (!ucet) return [];
  await tx.users.update({
    where: { id: userId }, data: { penize: penize(ucet.penize + (a.surovina1 ?? 0), ucet.banka) },
  });
  return [userId];
}

async function dokonciVyzkumJednotky(tx: Tx, a: SplatnaAkce): Promise<number[]> {
  const jednotka = platneId(JEDNOTKA_IDS, a, a.obchodniku, 'jednotky');
  if (a.mesto === null) return [];
  const data: Prisma.mestoUpdateManyMutationInput = {};
  data[`v${jednotka}`] = 1;
  const { count } = await tx.mesto.updateMany({ where: { id: a.mesto }, data });
  if (!count) return [];
  const mesto = await tx.mesto.findUnique({ where: { id: a.mesto }, select: { user: true } });
  return mesto ? [mesto.user] : [];
}

/** Výcvik jde po kusech: akce nese zbývající počet (surovina1) a po každém kusu se posune o délku. */
async function vycvicKus(tx: Tx, a: SplatnaAkce): Promise<number[]> {
  const jednotka = platneId(JEDNOTKA_IDS, a, a.obchodniku, 'jednotky');
  const m = await zamkniMesto(tx, a.mesto);
  if (!m) return [];
  const data: Prisma.mestoUpdateInput = {};
  data[`j${jednotka}`] = m[`j${jednotka}`] += 1;
  await tx.mesto.update({ where: { id: m.id }, data });
  await surovinyRefresh(tx, m, a.cas);

  const zbyva = (a.surovina1 ?? 1) - 1;
  // Stejné id jako předloha — fronta výcviku v UI drží klíč přes celou dávku.
  if (zbyva > 0) {
    await tx.akce.create({ data: { ...a, surovina1: zbyva, cas: a.cas + (a.delka ?? 0) } });
    return [];
  }
  return [m.user];
}

async function dorucPodporu(tx: Tx, a: SplatnaAkce): Promise<number[]> {
  await tx.pohyb.deleteMany({ where: { akce: a.id } });
  if (a.mesto === null) return [];
  const mesta = await zamkniMesta(tx, [...new Set([a.mesto, a.cil])]);
  const cil = mesta.get(a.cil);
  if (!cil) return [];

  const jednotky = { j1: a.j1, j2: a.j2, j3: a.j3, j4: a.j4, j5: a.j5, j6: a.j6, j7: a.j7, j8: a.j8 };
  const naklad = { surovina1: a.surovina1 ?? 0, surovina2: a.surovina2 ?? 0, surovina3: a.surovina3 ?? 0, surovina4: a.surovina4 ?? 0 };
  if (a.typ_jednotky === TYP_POHYBU.NavratUtoku || (a.mesto === a.cil && a.odkud !== null && a.odkud !== a.mesto)) {
    const posadka = {
      j1: cil.j1 + a.j1, j2: cil.j2 + a.j2, j3: cil.j3 + a.j3, j4: cil.j4 + a.j4,
      j5: cil.j5 + a.j5, j6: cil.j6 + a.j6, j7: cil.j7 + a.j7, j8: cil.j8 + a.j8,
    };
    await tx.mesto.update({ where: { id: cil.id }, data: posadka });
    await surovinyRefresh(tx, { ...cil, ...posadka }, a.cas);
    await surovinyPricti(tx, cil.id, [naklad.surovina1, naklad.surovina2, naklad.surovina3, naklad.surovina4]);
    return [cil.user];
  }
  const [podpora] = await tx.$queryRaw<{ id: number }[]>`
    SELECT id FROM podpory WHERE mesto = ${a.mesto} AND kde = ${a.cil} LIMIT 1 FOR UPDATE`;
  if (podpora) {
    await tx.podpory.update({ where: { id: podpora.id }, data: inkrementy({ ...jednotky, ...naklad }) });
  } else {
    await tx.podpory.create({ data: { mesto: a.mesto, kde: a.cil, ...jednotky, ...naklad } });
  }

  for (const m of mesta.values()) await surovinyRefresh(tx, m, a.cas);
  return [...mesta.values()].map(({ user }) => user);
}

function inkrementy<K extends string>(hodnoty: Record<K, number>): Record<K, { increment: number }> {
  const out = {} as Record<K, { increment: number }>;
  for (const k in hodnoty) out[k] = { increment: hodnoty[k] };
  return out;
}
