// Port herních vzorců z inc/classes/Mesto.php a User.php. Jména 1:1 s PHP metodami, ať jde
// vzorec dohledat grepem a test ho může porovnat s výsledkem předlohy.
import { HODNOTY, type BudovaId, type JednotkaId, type SurovinaId, type VyzkumId } from './data';

/** $cfg["speed"] z config.php */
export const RYCHLOST = 1;

export const SUROVINA_IDS = [1, 2, 3, 4] as const satisfies readonly SurovinaId[];
export const BUDOVA_IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const satisfies readonly BudovaId[];
export const VYZKUM_IDS = [1, 2, 3, 4, 5] as const satisfies readonly VyzkumId[];
export const JEDNOTKA_IDS = [1, 2, 3, 4, 5, 6, 7, 8] as const satisfies readonly JednotkaId[];
/** Hladomor i spotřeba (Mesto::jednotky_spotreba) počítají jen pěchotu j1–j4. */
export const PECHOTA_IDS = [1, 2, 3, 4] as const satisfies readonly JednotkaId[];

export function pechotniSpotreba(id: JednotkaId): number {
  return id <= 4 ? HODNOTY.jednotky[id].spotreba : 0;
}

export function spotrebaPechoty(pocty: Record<`j${(typeof PECHOTA_IDS)[number]}`, number | null>): number {
  return PECHOTA_IDS.reduce((sum, id) => sum + (pocty[`j${id}`] ?? 0) * pechotniSpotreba(id), 0);
}

export type Suroviny = readonly [number, number, number, number];
export type UrovneBudov = Record<`b${BudovaId}`, number>;
export type UrovneVyzkumu = Record<`v${VyzkumId}`, number>;

export function jeBudovaId(id: number | null): id is BudovaId {
  return BUDOVA_IDS.some(budova => budova === id);
}

/** Mesto::produkce — hodinová produkce suroviny při dané úrovni budovy. */
export function produkce(sur: SurovinaId, lvl: number): number {
  const p = HODNOTY.produkce[sur];
  return Math.round(p.zaklad * (lvl + 1) * p.nasobek ** lvl * RYCHLOST);
}

/** Mesto::sklad — kapacita skladu (b6). */
export function sklad(lvl: number): number {
  return Math.round(HODNOTY.sklad.zaklad * (lvl + 1) * HODNOTY.sklad.nasobek ** lvl);
}

/** User::banka — kapacita banky (b8). Předloha bere násobek ze skladu, ne z banky. */
export function banka(lvl: number): number {
  return Math.round(HODNOTY.banka.zaklad * (lvl + 1) * HODNOTY.sklad.nasobek ** lvl);
}

/** Mesto::budova_obyvatele */
export function budovaObyvatele(budova: BudovaId, lvl: number): number {
  if (lvl === 0) return 0;
  const b = HODNOTY.budovy[budova];
  return Math.round(b.spotreba_zaklad * b.spotreba_nasobek ** (lvl - 1));
}

export function spotreba(budovy: UrovneBudov): number {
  return BUDOVA_IDS.reduce((sum, id) => sum + budovaObyvatele(id, budovy[`b${id}`]), 0);
}

export function budovaSpotreba(id: BudovaId, cilovaUroven: number): number {
  return budovaObyvatele(id, cilovaUroven) - budovaObyvatele(id, cilovaUroven - 1);
}

export function budovaCena(id: BudovaId, cilovaUroven: number): Suroviny {
  const b = HODNOTY.budovy[id];
  const nasobek = b.nasobek ** (cilovaUroven - 1);
  const cena = (s: SurovinaId) => Math.round(b[`surovina${s}`] * nasobek);
  return [cena(1), cena(2), cena(3), cena(4)];
}

export function stavbaUrychleni(uroven: number, maximum = HODNOTY.budovy[1].maximum): number {
  return Math.sqrt(1 - (uroven - 1) / (maximum + 5));
}

export function budovaCas(hlavniUroven: number, id: BudovaId, cilovaUroven: number): number {
  const b = HODNOTY.budovy[id];
  return Math.round(b.cas * b.cas_nasobek ** (cilovaUroven - 1) * stavbaUrychleni(hlavniUroven));
}

export function budovaPozadavky(id: BudovaId, budovy: UrovneBudov, vyzkum: UrovneVyzkumu) {
  if (budovy[`b${id}`] !== 0) return [];
  const b = HODNOTY.budovy[id];
  return [
    ...BUDOVA_IDS.flatMap(id => b.pozadavky[id] ? [{
      typ: 'budova' as const, id, nutna: b.pozadavky[id], aktualni: budovy[`b${id}`],
    }] : []),
    ...VYZKUM_IDS.flatMap(id => b.pozadavky_vyzkum[id] ? [{
      typ: 'vyzkum' as const, id, nutna: b.pozadavky_vyzkum[id], aktualni: vyzkum[`v${id}`],
    }] : []),
  ];
}

export function dostupnostSklad(cena: Suroviny, kapacita: number): boolean {
  return cena.every(pocet => pocet <= kapacita);
}

/** Nejbližší okamžik v sekundách; null, pokud se potřebné zásoby časově nesejdou. */
export function dostupnostSurovin(cena: Suroviny, zasoby: Suroviny, produkce: Suroviny): number | null {
  let nejdrive = 0;
  let nejpozdeji = Infinity;
  for (const id of SUROVINA_IDS) {
    const i = id - 1;
    if (cena[i] === 0) continue;
    const chybi = cena[i] - zasoby[i];
    const tok = produkce[i] / 3600;
    if (chybi >= 0) {
      if (tok < 0 || (tok === 0 && chybi > 0)) return null;
      if (tok > 0) nejdrive = Math.max(nejdrive, chybi / tok);
    } else if (tok < 0) {
      nejpozdeji = Math.min(nejpozdeji, chybi / tok);
    }
  }
  return nejdrive <= nejpozdeji ? Math.round(nejdrive) : null;
}

/** Mesto::surovina — stav suroviny v čase `time`, oříznutý kapacitou skladu. */
export function surovina(pocet: number, produkce: number, zmena: number, sklad: number, time: number): number {
  return Math.min(Math.floor(pocet + (produkce * (time - zmena)) / 3600), sklad);
}

/** User::penize — peníze nad kapacitu banky propadají. */
export function penize(pocet: number, banka: number): number {
  return Math.min(pocet, banka);
}
