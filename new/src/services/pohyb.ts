import { Prisma, type PrismaClient, type mesto, type podpory } from '@prisma/client';
import {
  casVypravy, nakladDoNosnosti, parametryVypravy, poctyJednotek, TYP_POHYBU, type PoctyJednotek, type TypPohybu,
} from '@/lib/armyData';
import { oblastTrasy, najdiTrasu, type KrokTrasy, type Souradnice } from '@/lib/game/trasa';
import { JEDNOTKA_IDS, type Suroviny } from '@/lib/game/vzorce';
import { stavSurovin, surovinyPricti, surovinyRefresh, zamkniMesta } from './engine/mesto';
import { vTransakci, type Tx } from './engine/transakce';

const INT_MAX = 2_147_483_647;
export const jePlatnyPocet = (n: unknown): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= INT_MAX;

export async function nactiTrasu(db: PrismaClient, start: Souradnice, cil: Souradnice): Promise<KrokTrasy[]> {
  const smer = { start_x: start.x, start_y: start.y, target_x: cil.x, target_y: cil.y };
  const where = { start_x_start_y_target_x_target_y: smer };
  const cached = await db.cesta.findUnique({ where, select: { cesta: true } });
  if (cached) return JSON.parse(cached.cesta) as KrokTrasy[];

  const trasa = await vypocitejTrasu(db, start, cil);
  try {
    await db.cesta.create({ data: { ...smer, cesta: JSON.stringify(trasa) } });
    return trasa;
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
    const soubezny = await db.cesta.findUnique({ where, select: { cesta: true } });
    if (!soubezny) throw error;
    return JSON.parse(soubezny.cesta) as KrokTrasy[];
  }
}

export async function vypocitejTrasu(db: Pick<Tx, 'mapa'>, start: Souradnice, cil: Souradnice): Promise<KrokTrasy[]> {
  const pole = await db.mapa.findMany({ where: oblastTrasy(start, cil), select: { x: true, y: true, typ: true } });
  return najdiTrasu(start, cil, pole);
}

const chyba = (error: string) => ({ success: false as const, error });

export async function nahledVypravy(db: PrismaClient, user: number, mestoId: number, cilId: number) {
  const [start, cil] = await Promise.all([
    db.mesto.findFirst({ where: { id: mestoId, user } }),
    db.mesto.findUnique({ where: { id: cilId } }),
  ]);
  if (!start || !cil || start.id === cil.id) return chyba('Výchozí nebo cílové město není dostupné.');
  const trasa = await nactiTrasu(db, start, cil);
  return {
    success: true as const,
    start: { x: start.x, y: start.y },
    trasa,
    zasoby: stavSurovin(start, Math.floor(Date.now() / 1000)).map(n => Math.max(0, Math.floor(n))),
  };
}

export async function posliVypravu(
  db: PrismaClient, user: number, mestoId: number, cilId: number, pocty: readonly number[], naklad: Suroviny,
  typ: typeof TYP_POHYBU.Utok | typeof TYP_POHYBU.Podpora,
) {
  const jednotky = poctyJednotek(pocty);
  const { nosnost, minutNaPole } = parametryVypravy(jednotky);
  if (!minutNaPole) return chyba('Vyber alespoň jednu jednotku.');
  const celkem = naklad.reduce((sum, n) => sum + n, 0);
  if (typ === TYP_POHYBU.Utok && celkem > 0) return chyba('Útok vyráží bez nákladu.');
  if (celkem > nosnost) return chyba('Náklad překračuje nosnost výpravy.');
  const preview = await nahledVypravy(db, user, mestoId, cilId);
  if (!preview.success) return preview;

  return vTransakci(db, async tx => {
    const mesta = await zamkniMesta(tx, [mestoId, cilId]);
    const start = mesta.get(mestoId);
    const cil = mesta.get(cilId);
    if (!start || start.user !== user || !cil) return chyba('Výchozí nebo cílové město není dostupné.');
    if (typ === TYP_POHYBU.Utok && cil.user === user) return chyba('Nemůžeš útočit na vlastní město.');
    if (JEDNOTKA_IDS.some(id => jednotky[`j${id}`] > start[`j${id}`])) {
      return chyba('Ve městě není dost jednotek.');
    }
    const ted = Math.floor(Date.now() / 1000);
    const zasoby = stavSurovin(start, ted);
    if (naklad.some((n, i) => n > Math.max(0, zasoby[i]))) return chyba('Ve městě není dost surovin.');
    const data = poctyJednotek(JEDNOTKA_IDS.map(id => start[`j${id}`] - jednotky[`j${id}`]));
    await tx.mesto.update({ where: { id: start.id }, data });
    await zalozPohyb(tx, start, cil, start.id, jednotky, naklad, preview.trasa, minutNaPole, ted, typ);
    await surovinyRefresh(tx, { ...start, ...data }, ted);
    const [s1, s2, s3, s4] = naklad;
    await surovinyPricti(tx, start.id, [-s1, -s2, -s3, -s4]);
    return { success: true as const };
  });
}

export async function stahniPodporu(db: PrismaClient, user: number, mestoId: number, podporaId: number) {
  const [home, podpora] = await Promise.all([
    db.mesto.findFirst({ where: { id: mestoId, user } }),
    db.podpory.findFirst({ where: { id: podporaId, mesto: mestoId } }),
  ]);
  if (!home || !podpora || podpora.kde === home.id) return chyba('Podpora už není k dispozici.');
  const host = await db.mesto.findUnique({ where: { id: podpora.kde } });
  if (!host) return chyba('Město s podporou není dostupné.');
  const trasa = await nactiTrasu(db, host, home);

  return vTransakci(db, async tx => {
    const mesta = await zamkniMesta(tx, [home.id, host.id]);
    const start = mesta.get(host.id);
    const cil = mesta.get(home.id);
    if (!start || !cil || cil.user !== user) return chyba('Podpora už není k dispozici.');
    const [oddil] = await tx.$queryRaw<podpory[]>`
      SELECT * FROM podpory
      WHERE id = ${podporaId} AND mesto = ${cil.id} AND kde = ${start.id}
      FOR UPDATE`;
    if (!oddil) return chyba('Podpora už není k dispozici.');
    const jednotky = poctyJednotek(JEDNOTKA_IDS.map(id => oddil[`j${id}`]));
    const { minutNaPole, nosnost } = parametryVypravy(jednotky);
    if (!minutNaPole) return chyba('V podpoře už nejsou žádné jednotky.');
    // Po hladomoru může mít podpora méně nosičů. Přebytek připadne hostitelskému městu.
    const naklad = nakladDoNosnosti([oddil.surovina1, oddil.surovina2, oddil.surovina3, oddil.surovina4], nosnost);
    const [s1, s2, s3, s4] = naklad;
    const ted = Math.floor(Date.now() / 1000);
    await tx.podpory.delete({ where: { id: oddil.id } });
    await zalozPohyb(tx, cil, cil, start.id, jednotky, naklad, trasa, minutNaPole, ted, TYP_POHYBU.Podpora);
    await surovinyRefresh(tx, start, ted);
    await surovinyPricti(tx, start.id, [
      oddil.surovina1 - s1, oddil.surovina2 - s2, oddil.surovina3 - s3, oddil.surovina4 - s4,
    ]);
    await surovinyRefresh(tx, cil, ted);
    return { success: true as const };
  });
}

export async function zalozPohyb(
  tx: Tx, home: mesto, cil: mesto, odkud: number, jednotky: PoctyJednotek, naklad: Suroviny,
  trasa: KrokTrasy[], minutNaPole: number, ted: number, typ: TypPohybu,
) {
  const cas = ted + casVypravy(trasa.at(-1)?.[2] ?? 0, minutNaPole);
  const [surovina1, surovina2, surovina3, surovina4] = naklad;
  const akce = await tx.akce.create({ data: {
    user: home.user, mesto: home.id, cil: cil.id, odkud, typ: 6, typ_jednotky: typ, cas, dokonceni: cas,
    ...jednotky, surovina1, surovina2, surovina3, surovina4,
  }, select: { id: true } });
  if (trasa.length) await tx.pohyb.createMany({
    data: trasa.map(([x, y, vzdalenost]) => ({ akce: akce.id, x, y, cas: ted + casVypravy(vzdalenost, minutNaPole) })),
  });
}
