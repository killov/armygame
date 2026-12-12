import { HODNOTY, type JednotkaId } from './game/data';
import {
  JEDNOTKA_IDS, pechotniSpotreba, stavbaUrychleni,
  type Suroviny, type UrovneBudov, type UrovneVyzkumu,
} from './game/vzorce';
import { chybiciPozadavky } from './vyzkumData';

export type VycvikovaBudova = 10 | 11;
export type PoctyJednotek = Record<`j${JednotkaId}`, number>;
export const TYP_POHYBU = { Utok: 0, Podpora: 1, NavratUtoku: 2 } as const;
export type TypPohybu = (typeof TYP_POHYBU)[keyof typeof TYP_POHYBU];
export const BEZ_NAKLADU: Suroviny = [0, 0, 0, 0];

export function nakladDoNosnosti([s1, s2, s3, s4]: Suroviny, nosnost: number): Suroviny {
  // Suroviny se nakládají v pořadí skladových slotů.
  const vezmi = (pocet: number) => {
    const nalozeno = Math.min(Math.max(0, pocet), nosnost);
    nosnost -= nalozeno;
    return nalozeno;
  };
  return [vezmi(s1), vezmi(s2), vezmi(s3), vezmi(s4)];
}

export function parametryVypravy(jednotky: PoctyJednotek) {
  let nosnost = 0;
  let pechota = 0;
  let mista = 0;
  let pechotniCas = 0;
  let vozovyCas = 0;
  for (const id of JEDNOTKA_IDS) {
    const pocet = jednotky[`j${id}`];
    if (pocet <= 0) continue;
    const info = HODNOTY.jednotky[id];
    nosnost += pocet * info.nosnost;
    if (id <= 4) {
      pechota += pocet;
      pechotniCas = Math.max(pechotniCas, info.rychlost);
    } else {
      mista += pocet * info.nosnost_pechoty;
      vozovyCas = Math.max(vozovyCas, info.rychlost);
    }
  }
  return { nosnost, minutNaPole: mista >= pechota ? vozovyCas : pechotniCas };
}

export function casVypravy(vzdalenost: number, minutNaPole: number): number {
  return vzdalenost * minutNaPole * 6;
}

export function poctyJednotek(pocty: readonly number[]): PoctyJednotek {
  const [j1 = 0, j2 = 0, j3 = 0, j4 = 0, j5 = 0, j6 = 0, j7 = 0, j8 = 0] = pocty;
  return { j1, j2, j3, j4, j5, j6, j7, j8 };
}

export function jeJednotkaId(id: number | null): id is JednotkaId {
  return JEDNOTKA_IDS.some(jednotka => jednotka === id);
}

export function vycvikovaBudova(id: JednotkaId): VycvikovaBudova {
  return id <= 4 ? 10 : 11;
}

export function jednotkaCena(id: JednotkaId, vyzkum: boolean): Suroviny {
  const j = HODNOTY.jednotky[id];
  return vyzkum
    ? [j.vyzkum_surovina1, j.vyzkum_surovina2, j.vyzkum_surovina3, j.vyzkum_surovina4]
    : [j.surovina1, j.surovina2, j.surovina3, j.surovina4];
}

export function jednotkaCas(id: JednotkaId, urovenBudovy: number, vyzkum: boolean): number {
  const j = HODNOTY.jednotky[id];
  const maximum = HODNOTY.budovy[vycvikovaBudova(id)].maximum;
  return Math.round((vyzkum ? j.vyzkum_cas : j.cas) * stavbaUrychleni(urovenBudovy, maximum));
}

export function jednotkaPozadavky(id: JednotkaId, budovy: UrovneBudov, vyzkumy: UrovneVyzkumu): string[] {
  const j = HODNOTY.jednotky[id];
  return chybiciPozadavky(budovy, vyzkumy, vycvikovaBudova(id), j.vyzkum_pozadavky_budovy, j.vyzkum_pozadavky_vyzkum);
}

export function jednotkyMax(id: JednotkaId, zasoby: Suroviny, volnaPopulace: number): number {
  const spotreba = pechotniSpotreba(id);
  const mezPopulace = spotreba > 0 ? Math.floor(volnaPopulace / spotreba) : Infinity;
  return Math.max(0, Math.min(
    mezPopulace,
    ...jednotkaCena(id, false).map((cena, i) => cena > 0 ? Math.floor(zasoby[i] / cena) : Infinity),
  ));
}
