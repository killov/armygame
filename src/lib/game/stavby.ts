import { HODNOTY, type BudovaId } from './data';
import { LANG, nazevBudovy, nazevVyzkumu } from './lang';
import {
  budovaCas, budovaCena, budovaPozadavky, budovaSpotreba, dostupnostSklad, dostupnostSurovin,
  jeBudovaId, type Suroviny, type UrovneBudov, type UrovneVyzkumu,
} from './vzorce';

const LIMIT_STAVEB = 3;

type AkceStavby = { id: number; typ: number | null; budova: number | null; cas: number | null; dokonceni: number };

export function stavebniFronta(mesto: UrovneBudov, akce: readonly AkceStavby[]) {
  const urovne = { ...mesto };
  return akce
    .filter(a => a.typ === 1)
    .map(a => ({ ...a, konec: a.cas ?? a.dokonceni }))
    .sort((a, b) => a.konec - b.konec || a.id - b.id)
    .map(a => ({ ...a, cilovaUroven: jeBudovaId(a.budova) ? ++urovne[`b${a.budova}`] : null }));
}

export type StavebniFronta = ReturnType<typeof stavebniFronta>;

export function nabidkaStavby(
  id: BudovaId, mesto: UrovneBudov, user: UrovneVyzkumu, fronta: StavebniFronta,
  zasoby: Suroviny, produkce: Suroviny, sklad: number,
) {
  const uroven = mesto[`b${id}`];
  const cilovaUroven = uroven + fronta.filter(a => a.budova === id).length + 1;
  const maximum = HODNOTY.budovy[id].maximum;
  const cena = budovaCena(id, cilovaUroven);
  const pozadavky = budovaPozadavky(id, mesto, user).map(p => ({
    ...p, nazev: p.typ === 'budova' ? nazevBudovy(p.id) : nazevVyzkumu(p.id),
  }));
  const chybejici = pozadavky.find(p => p.aktualni < p.nutna);
  const jeMaximum = cilovaUroven > maximum;
  let chyba: string | null = null;
  let cekani: number | null = null;
  if (fronta.length >= LIMIT_STAVEB) {
    chyba = 'Fronta staveb je plná (max 3)';
  } else if (chybejici) {
    chyba = `Nesplněný požadavek: ${chybejici.nazev}, úroveň ${chybejici.nutna} (máš ${chybejici.aktualni})`;
  } else if (jeMaximum) {
    chyba = `Budova dosáhla maximální úrovně (${maximum})`;
  } else if (cena.some((pocet, i) => pocet > zasoby[i])) {
    chyba = 'Nedostatek surovin';
    if (!dostupnostSklad(cena, sklad)) {
      chyba += `. ${LANG[135]}`;
    } else {
      cekani = dostupnostSurovin(cena, zasoby, produkce);
      if (cekani === null) chyba += '. Dostatek surovin nikdy';
    }
  }
  return {
    id, uroven, cilovaUroven, maximum, jeMaximum, cena, pozadavky, chyba, cekani,
    delka: budovaCas(mesto.b1, id, cilovaUroven),
    spotreba: budovaSpotreba(id, cilovaUroven),
  };
}

export type NabidkaStavby = ReturnType<typeof nabidkaStavby>;
