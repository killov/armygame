import { HODNOTY } from './data';

export const TYP_OBCHODU = 3;
export const OBCHOD = { Prodej: 1, Nakup: 2, Preprava: 3 } as const;
export type DruhObchodu = typeof OBCHOD[keyof typeof OBCHOD];

const trziste = HODNOTY.trziste;
export const DELKA_OBCHODU = trziste.delka;

export function obchodnici(uroven: number): number {
  return Math.round(trziste.obchodnici * uroven * trziste.nasobek ** (uroven - 1));
}

export function potrebniObchodnici(mnozstvi: number): number {
  return Math.ceil(mnozstvi / trziste.nosnost);
}

export function cenaObchodu(druh: typeof OBCHOD.Prodej | typeof OBCHOD.Nakup, mnozstvi: number): number {
  return Math.floor(druh === OBCHOD.Prodej ? mnozstvi * trziste.pomer : mnozstvi / trziste.pomer);
}
