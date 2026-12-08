// Operace nad městem sdílené akcemi a hladomorem — port Mesto::suroviny_refresh a suroviny_pricti.
import { Prisma, type mesto } from '@prisma/client';
import { cityModelTier, citySpriteTier, tileBlock } from '../../lib/game/mapBlocks';
import { produkce, sklad, spotreba, spotrebaPechoty, surovina, type Suroviny } from '../../lib/game/vzorce';
import { bumpMapBlocks } from '../../repositories/mapBlockVersions';
import type { Tx } from './transakce';

export type { Suroviny } from '../../lib/game/vzorce';

export const SUM_PECHOTA = { j1: true, j2: true, j3: true, j4: true } as const;

/**
 * Načte a zamkne města (FOR UPDATE čte poslední commitnutý stav, ne snapshot transakce).
 * Pořadí podle id drží stejné pořadí zámků napříč workery, takže se dvojice měst nezasekne navzájem.
 */
export async function zamkniMesta(tx: Tx, ids: readonly number[]): Promise<Map<number, mesto>> {
  const rows = await tx.$queryRaw<mesto[]>`
    SELECT * FROM mesto WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
  return new Map(rows.map((m) => [m.id, m]));
}

export async function zamkniMesto(tx: Tx, id: number | null): Promise<mesto | undefined> {
  if (id === null) return undefined;
  return (await zamkniMesta(tx, [id])).get(id);
}

export async function spotrebaJednotek(tx: Tx, m: mesto): Promise<number> {
  const cesty = await tx.akce.aggregate({ where: { typ: 6, mesto: m.id }, _sum: SUM_PECHOTA });
  const podpory = await tx.podpory.aggregate({ where: { kde: m.id }, _sum: SUM_PECHOTA });
  return spotrebaPechoty(m) + spotrebaPechoty(cesty._sum) + spotrebaPechoty(podpory._sum);
}

export function stavSurovin(m: mesto, time: number): Suroviny {
  const t = Math.max(time, m.suroviny_time);
  const stav = (pocet: number, prod: number) => surovina(pocet, prod, m.suroviny_time, m.sklad, t);
  return [
    stav(m.surovina1, m.surovina1_produkce),
    stav(m.surovina2, m.surovina2_produkce),
    stav(m.surovina3, m.surovina3_produkce),
    stav(m.surovina4, m.surovina4_produkce),
  ];
}

export async function ulozSuroviny(tx: Tx, mestoId: number, time: number, [s1, s2, s3, s4]: Suroviny): Promise<void> {
  await tx.mesto.update({
    where: { id: mestoId },
    data: { surovina1: s1, surovina2: s2, surovina3: s3, surovina4: s4, suroviny_time: time },
  });
}

/**
 * Mesto::suroviny_refresh — dopočítá suroviny k času `time` a přepočítá produkci, sklad a populaci
 * podle aktuálních budov a armády (vlastní, na cestě i cizí podpory ve městě). `m` musí nést
 * stav po změně, kterou akce udělala (úroveň budovy, počet jednotek).
 */
export async function surovinyRefresh(tx: Tx, m: mesto, time: number): Promise<void> {
  // Request hráče mohl suroviny mezitím uložit k pozdějšímu času; zpětný čas by produkci odečetl.
  const t = Math.max(time, m.suroviny_time);
  const populace = spotreba(m);
  const krmeni = populace + await spotrebaJednotek(tx, m);
  const [s1, s2, s3, s4] = stavSurovin(m, t);

  await tx.mesto.update({
    where: { id: m.id },
    data: {
      surovina1: s1,
      surovina2: s2,
      surovina3: s3,
      surovina4: s4,
      surovina1_produkce: produkce(1, m.b2),
      surovina2_produkce: produkce(2, m.b3),
      surovina3_produkce: produkce(3, m.b4),
      surovina4_produkce: produkce(4, m.b5) - krmeni,
      sklad: sklad(m.b6),
      suroviny_time: t,
      populace,
    },
  });
  if (citySpriteTier(populace) !== citySpriteTier(m.populace) || cityModelTier(populace) !== cityModelTier(m.populace)) {
    await bumpMapBlocks(tx, [tileBlock(m.x, m.y)]);
  }
}

/**
 * Mesto::suroviny_pricti — přičte k uloženému stavu bez ohledu na sklad (ořízne se až při čtení).
 * Zaniklé město tiše přeskočí, stejně jako UPDATE v předloze.
 */
export async function surovinyPricti(tx: Tx, mestoId: number, [s1, s2, s3, s4]: Suroviny): Promise<void> {
  await tx.mesto.updateMany({
    where: { id: mestoId },
    data: {
      surovina1: { increment: s1 },
      surovina2: { increment: s2 },
      surovina3: { increment: s3 },
      surovina4: { increment: s4 },
    },
  });
}
