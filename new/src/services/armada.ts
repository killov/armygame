import type { akce, mesto, PrismaClient } from '@prisma/client';
import {
  jeJednotkaId, jednotkaCas, jednotkaCena, jednotkaPozadavky, jednotkyMax,
  vycvikovaBudova,
} from '../lib/armyData';
import type { JednotkaId } from '../lib/game/data';
import { pechotniSpotreba, spotreba, spotrebaPechoty } from '../lib/game/vzorce';
import { unixNow } from './engine';
import { stavSurovin, SUM_PECHOTA, zamkniMesto } from './engine/mesto';
import { vTransakci, type Tx } from './engine/transakce';

export async function vycvikovaFronta(tx: Tx, mesto: number) {
  const rows = await tx.akce.findMany({
    where: { mesto, typ: { in: [4, 5] } },
    orderBy: [{ cas: 'asc' }, { id: 'asc' }],
  });
  return frontaJednotek(rows);
}

export function frontaJednotek(rows: readonly akce[]) {
  return rows.flatMap(a => {
    const id = a.obchodniku ?? a.typ_jednotky;
    return (a.typ === 4 || a.typ === 5) && jeJednotkaId(id) && a.cas !== null
      ? [{ ...a, jednotka: id, cas: a.cas, budovaVycviku: vycvikovaBudova(id) }]
      : [];
  }).sort((a, b) => a.cas - b.cas || a.id - b.id);
}

export type VycvikovaFronta = Awaited<ReturnType<typeof vycvikovaFronta>>;

export function konecVycviku(a: Pick<akce, 'typ' | 'dokonceni'> & { cas: number }): number {
  return a.typ === 5 ? Math.max(a.cas, a.dokonceni) : a.cas;
}

export async function volnaPopulace(tx: Tx, m: mesto, fronta: VycvikovaFronta) {
  const [naCeste, vPodpore] = await Promise.all([
    tx.akce.aggregate({ where: { mesto: m.id, typ: 6 }, _sum: SUM_PECHOTA }),
    tx.podpory.aggregate({ where: { mesto: m.id }, _sum: SUM_PECHOTA }),
  ]);
  const rezervovano = fronta.reduce((sum, a) => a.typ === 5
    ? sum + (a.surovina1 ?? 1) * pechotniSpotreba(a.jednotka)
    : sum, 0);

  // Populace budov udává, kolik vlastní pěchoty může město naverbovat.
  return Math.max(0, spotreba(m) - spotrebaPechoty(m) - spotrebaPechoty(naCeste._sum)
    - spotrebaPechoty(vPodpore._sum) - rezervovano);
}

export async function zaradJednotku(
  prisma: PrismaClient, userId: number, mestoId: number, id: JednotkaId, pocet: number, vyzkum: boolean,
) {
  return vTransakci(prisma, async tx => {
    const m = await zamkniMesto(tx, mestoId);
    if (!m || m.user !== userId) return { success: false, error: 'Nemáš přístup k tomuto městu' };
    const budova = vycvikovaBudova(id);
    const level = m[`b${budova}`];
    if (!level) return { success: false, error: 'Chybí výcviková budova' };
    const odemcena = m[`v${id}`] > 0;
    if (vyzkum && odemcena) return { success: false, error: 'Jednotka je už vyzkoumaná' };
    if (!vyzkum && !odemcena) return { success: false, error: 'Jednotku musíš nejprve vyzkoumat' };

    const fronta = await vycvikovaFronta(tx, m.id);
    const now = Math.max(unixNow(), m.suroviny_time);
    const zasoby = stavSurovin(m, now);
    const cena = jednotkaCena(id, vyzkum);
    if (vyzkum) {
      if (fronta.some(a => a.typ === 4 && a.jednotka === id)) {
        return { success: false, error: 'Výzkum jednotky už je ve frontě' };
      }
      const user = await tx.users.findUnique({ where: { id: userId } });
      if (!user) return { success: false, error: 'Uživatel nenalezen' };
      const chybi = jednotkaPozadavky(id, m, user);
      if (chybi.length) return { success: false, error: `Nesplněné požadavky: ${chybi.join(', ')}` };
      if (cena.some((c, i) => c > 0 && c > zasoby[i])) return { success: false, error: 'Nedostatek surovin' };
    } else {
      const volna = pechotniSpotreba(id) ? await volnaPopulace(tx, m, fronta) : 0;
      const max = jednotkyMax(id, zasoby, volna);
      if (pocet > max) return { success: false, error: `Podle zásob a populace lze vycvičit nejvýše ${max} ks` };
    }

    const start = fronta.filter(a => a.budovaVycviku === budova)
      .reduce((konec, a) => Math.max(konec, konecVycviku(a)), now);
    const delka = jednotkaCas(id, level, vyzkum);
    const konec = start + delka * pocet;
    if (konec > 2_147_483_647) return { success: false, error: 'Výcviková fronta je příliš dlouhá' };

    await tx.mesto.update({
      where: { id: m.id },
      data: {
        surovina1: zasoby[0] - cena[0] * pocet,
        surovina2: zasoby[1] - cena[1] * pocet,
        surovina3: zasoby[2] - cena[2] * pocet,
        surovina4: zasoby[3] - cena[3] * pocet,
        suroviny_time: now,
      },
    });
    await tx.akce.create({
      data: {
        user: userId, mesto: m.id, cil: 0, budova: budova - 9, delka,
        cas: start + delka, dokonceni: konec, typ: vyzkum ? 4 : 5,
        typ_jednotky: id, obchodniku: id, surovina1: vyzkum ? 0 : pocet,
        j1: 0, j2: 0, j3: 0, j4: 0, j5: 0, j6: 0, j7: 0, j8: 0,
      },
    });
    return { success: true };
  });
}
