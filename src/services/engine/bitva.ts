import { Prisma, type akce, type mesto, type podpory } from '@prisma/client';
import {
  BEZ_NAKLADU, nakladDoNosnosti, parametryVypravy, poctyJednotek, TYP_POHYBU, type PoctyJednotek,
} from '../../lib/armyData';
import { fightBattle, type BattleUnit } from '../../lib/game/battle';
import { HODNOTY } from '../../lib/game/data';
import type { Souradnice } from '../../lib/game/trasa';
import { JEDNOTKA_IDS, type Suroviny } from '../../lib/game/vzorce';
import { vypocitejTrasu, zalozPohyb } from '../pohyb';
import { stavSurovin, surovinyPricti, surovinyRefresh, zamkniMesta } from './mesto';
import type { Tx } from './transakce';

// Předloha má u jednotek nulový útok i obranu a zdraví nedefinuje.
// Výchozí útok a zdraví umožní bitvy, dokud nevznikne vyvážení jednotlivých typů.
const JEDNOTKY: Readonly<Record<string, BattleUnit>> = Object.fromEntries(JEDNOTKA_IDS.map(id => {
  const j = HODNOTY.jednotky[id];
  return [`j${id}`, { attack: j.utok || 12, shield: Math.max(j.obrana_pechota, j.obrana_stroje), health: 16 }];
}));

const pocty = (oddil: PoctyJednotek) => poctyJednotek(JEDNOTKA_IDS.map(id => oddil[`j${id}`]));
const bezJednotek = (oddil: PoctyJednotek) => JEDNOTKA_IDS.every(id => oddil[`j${id}`] === 0);

export async function dorucUtok(tx: Tx, a: akce, cas: number): Promise<number[]> {
  const mesta = a.mesto === null ? new Map<number, mesto>() : await zamkniMesta(tx, [a.mesto, a.cil]);
  const home = a.mesto === null ? undefined : mesta.get(a.mesto);
  const cil = mesta.get(a.cil);
  const posledniKrok = home && !cil ? await tx.pohyb.findFirst({
    where: { akce: a.id }, orderBy: [{ cas: 'desc' }, { id: 'desc' }], select: { x: true, y: true },
  }) : null;
  await tx.pohyb.deleteMany({ where: { akce: a.id } });
  if (!home || home.user !== a.user) return [];

  const utocnici = pocty(a);
  if (!cil || cil.user === home.user) {
    await vratUtocniky(tx, home, a.cil, cil ?? posledniKrok ?? home, utocnici, BEZ_NAKLADU, cas);
    await surovinyRefresh(tx, home, cas);
    return [home.user];
  }

  const podpory = await tx.$queryRaw<podpory[]>`
    SELECT * FROM podpory WHERE kde = ${cil.id} ORDER BY id FOR UPDATE`;
  const obranci = poctyJednotek(JEDNOTKA_IDS.map(id =>
    podpory.reduce((sum, p) => sum + p[`j${id}`], cil[`j${id}`]),
  ));
  const result = fightBattle(JEDNOTKY, { id: home.user, units: utocnici }, { id: cil.user, units: obranci });
  const posledniKolo = result.log[result.log.length - 1];
  const prezili = poctyJednotek(JEDNOTKA_IDS.map(id => posledniKolo.side1[`j${id}`]));
  const ztratyUtocnika = poctyJednotek(JEDNOTKA_IDS.map(id => utocnici[`j${id}`] - prezili[`j${id}`]));
  const ztratyObrance = poctyJednotek(JEDNOTKA_IDS.map(id => obranci[`j${id}`] - posledniKolo.side2[`j${id}`]));

  const { posadka, nakladPodpor } = await odepisObrance(tx, cil, podpory, ztratyObrance);
  const korist = result.winner === 1
    ? nakladDoNosnosti(stavSurovin(cil, cas), parametryVypravy(prezili).nosnost)
    : BEZ_NAKLADU;

  await vratUtocniky(tx, home, cil.id, cil, prezili, korist, cas);
  await surovinyRefresh(tx, home, cas);
  await surovinyRefresh(tx, { ...cil, ...posadka }, cas);
  await surovinyPricti(tx, cil.id, [
    nakladPodpor[0] - korist[0], nakladPodpor[1] - korist[1],
    nakladPodpor[2] - korist[2], nakladPodpor[3] - korist[3],
  ]);
  await tx.bitevni_hlaseni.create({ data: {
    akce: a.id, cas, utocnik: home.user, obrance: cil.user,
    mesto_utocnika: home.jmeno, mesto_obrance: cil.jmeno,
    vitez: result.winner, stesti: result.luck, kola: result.log.length,
    ztraty_utocnika: ztratyUtocnika, ztraty_obrance: ztratyObrance, korist: [...korist],
  } });
  return [home.user, cil.user];
}

async function vratUtocniky(
  tx: Tx, home: mesto, odkud: number, start: Souradnice, jednotky: PoctyJednotek, korist: Suroviny, cas: number,
) {
  const { minutNaPole } = parametryVypravy(jednotky);
  if (!minutNaPole) return;
  const trasa = await vypocitejTrasu(tx, start, home);
  await zalozPohyb(tx, home, home, odkud, jednotky, korist, trasa, minutNaPole, cas, TYP_POHYBU.NavratUtoku);
}

async function odepisObrance(tx: Tx, cil: mesto, podpory: podpory[], ztraty: PoctyJednotek) {
  const zbyva = { ...ztraty };
  // Port vybírá druh padlé jednotky. Ztráty téhož druhu jdou nejdřív z posádky, pak z podpor v pořadí id.
  const odepis = (oddil: PoctyJednotek) => poctyJednotek(JEDNOTKA_IDS.map(id => {
    const key = `j${id}` as const;
    const ztraceno = Math.min(oddil[key], zbyva[key]);
    zbyva[key] -= ztraceno;
    return oddil[key] - ztraceno;
  }));
  const posadka = odepis(cil);
  if (JEDNOTKA_IDS.some(id => posadka[`j${id}`] !== cil[`j${id}`])) {
    await tx.mesto.update({ where: { id: cil.id }, data: posadka });
  }

  const smazat: number[] = [];
  const upravit: (PoctyJednotek & { id: number })[] = [];
  const naklad: [number, number, number, number] = [0, 0, 0, 0];
  for (const p of podpory) {
    const prezili = odepis(p);
    if (bezJednotek(prezili)) {
      smazat.push(p.id);
      naklad[0] += p.surovina1;
      naklad[1] += p.surovina2;
      naklad[2] += p.surovina3;
      naklad[3] += p.surovina4;
    } else if (JEDNOTKA_IDS.some(id => prezili[`j${id}`] !== p[`j${id}`])) {
      upravit.push({ ...prezili, id: p.id });
    }
  }

  if (smazat.length) await tx.podpory.deleteMany({ where: { id: { in: smazat } } });
  if (upravit.length) {
    const sloupce = JEDNOTKA_IDS.map(id => {
      const key = `j${id}` as const;
      const sloupec = Prisma.raw(key);
      const hodnoty = upravit.map(p => Prisma.sql`WHEN ${p.id} THEN ${p[key]}`);
      return Prisma.sql`${sloupec} = CASE id ${Prisma.join(hodnoty, ' ')} END`;
    });
    await tx.$executeRaw`
      UPDATE podpory SET ${Prisma.join(sloupce)} WHERE id IN (${Prisma.join(upravit.map(p => p.id))})`;
  }
  return { posadka, nakladPodpor: naklad };
}
