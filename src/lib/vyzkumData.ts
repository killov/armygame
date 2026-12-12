import { HODNOTY, type BudovaId, type Pozadavky, type VyzkumId } from './game/data';
import { nazevBudovy } from './game/lang';
import { BUDOVA_IDS, VYZKUM_IDS, stavbaUrychleni, type UrovneBudov, type UrovneVyzkumu } from './game/vzorce';

// PHP má pro výzkumy zástupné názvy Vyzkum1 až Vyzkum5.
const NAZVY: Record<VyzkumId, string> = {
  1: 'Taktika',
  2: 'Logistika',
  3: 'Průzkum',
  4: 'Obrana',
  5: 'Výzbroj',
};

export function nazevVyzkumu(id: VyzkumId): string {
  return NAZVY[id];
}

export function jeVyzkumId(id: number | null): id is VyzkumId {
  return VYZKUM_IDS.some(vyzkum => vyzkum === id);
}

export function vyzkumCena(id: VyzkumId, currentLevel: number): number {
  const v = HODNOTY.vyzkum[id];
  return Math.round(v.cena * v.nasobek ** currentLevel);
}

export function vyzkumCas(id: VyzkumId, currentLevel: number, urovenLaboratore: number): number {
  const v = HODNOTY.vyzkum[id];
  return Math.round(v.cas * v.cas_nasobek ** currentLevel * stavbaUrychleni(urovenLaboratore, HODNOTY.budovy[7].maximum));
}

export function chybiciPozadavky(
  budovy: UrovneBudov, vyzkumy: UrovneVyzkumu, hlavniBudova: BudovaId, pozadavkyBudov: Pozadavky, pozadavkyVyzkumu: Pozadavky,
): string[] {
  return [
    ...BUDOVA_IDS.flatMap(id => {
      const uroven = Math.max(pozadavkyBudov[id] ?? 0, id === hlavniBudova ? 1 : 0);
      return budovy[`b${id}`] < uroven ? [`${nazevBudovy(id)}, úroveň ${uroven}`] : [];
    }),
    ...VYZKUM_IDS.flatMap(id => {
      const uroven = pozadavkyVyzkumu[id] ?? 0;
      return vyzkumy[`v${id}`] < uroven ? [`${nazevVyzkumu(id)}, úroveň ${uroven}`] : [];
    }),
  ];
}

export function vyzkumPozadavky(id: VyzkumId, budovy: UrovneBudov, vyzkumy: UrovneVyzkumu): string[] {
  const v = HODNOTY.vyzkum[id];
  return chybiciPozadavky(budovy, vyzkumy, 7, v.pozadavky_budova, v.pozadavky);
}
