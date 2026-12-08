import { HODNOTY, type JednotkaId } from './game/data';
import {
  JEDNOTKA_IDS, pechotniSpotreba, stavbaUrychleni,
  type Suroviny, type UrovneBudov, type UrovneVyzkumu,
} from './game/vzorce';
import { chybiciPozadavky } from './vyzkumData';

export type VycvikovaBudova = 10 | 11;
export type PoctyJednotek = Record<`j${JednotkaId}`, number>;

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
