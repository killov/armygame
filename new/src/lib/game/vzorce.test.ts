import { describe, expect, it } from 'vitest';
import { hasPhp, phpGameJson } from './phpSource';
import { HODNOTY } from './data';
import {
  banka, BUDOVA_IDS, budovaCas, budovaCena, budovaObyvatele, budovaPozadavky, budovaSpotreba,
  dostupnostSklad, dostupnostSurovin, penize, produkce, sklad, spotreba, surovina,
  SUROVINA_IDS, type Suroviny,
} from './vzorce';

const LEVELS = Array.from({ length: 31 }, (_, i) => i);
const EMPTY_CITY = { b1: 0, b2: 0, b3: 0, b4: 0, b5: 0, b6: 0, b7: 0, b8: 0, b9: 0, b10: 0, b11: 0 };
const EMPTY_RESEARCH = { v1: 0, v2: 0, v3: 0, v4: 0, v5: 0 };
const HLAVNI_LEVELS = [0, 1, 5, 15, 30];
const DOSTUPNOST: readonly [Suroviny, Suroviny, Suroviny][] = [
  [[200, 300, 0, 0], [100, 100, -3, 5], [3600, 3600, 20, -3600]],
  [[200, 300, 0, 100], [100, 100, 0, 150], [3600, 3600, 20, -3600]],
  [[200, 300, 0, 100], [100, 100, 0, 300], [3600, 3600, 20, -3600]],
  [[200, 0, 0, 100], [100, 100, 0, 100], [3600, 3600, 20, -3600]],
  [[1100, 0, 0, 0], [100, 0, 0, 0], [20, 20, 20, 20]],
];

describe('vzorce', () => {
  it('sedí na ručně spočítaných hodnotách', () => {
    expect(produkce(1, 0)).toBe(20);
    expect(produkce(4, 3)).toBe(138);
    expect(sklad(0)).toBe(1000);
    expect(sklad(5)).toBe(9663);
    expect(banka(0)).toBe(1000);
    expect(budovaObyvatele(1, 0)).toBe(0);
    expect(budovaObyvatele(1, 1)).toBe(3);
  });

  it('surovina přičte produkci za uplynulý čas a ořízne ji skladem', () => {
    expect(surovina(100, 3600, 1000, 5000, 1010)).toBe(110);
    expect(surovina(100, 3600, 1000, 105, 1010)).toBe(105);
    expect(surovina(100, -3600, 1000, 5000, 1200)).toBe(-100);
  });

  it('penize nepustí nad banku', () => {
    expect(penize(500, 1000)).toBe(500);
    expect(penize(1500, 1000)).toBe(1000);
  });

  it('nedostupný je chybějící zdroj s nulovou produkcí, přesná zásoba stačí', () => {
    expect(dostupnostSurovin([50, 0, 0, 0], [49, 0, 0, 0], [0, 0, 0, 0])).toBeNull();
    expect(dostupnostSurovin([50, 0, 0, 0], [50, 0, 0, 0], [0, 0, 0, 0])).toBe(0);
  });

  describe.runIf(hasPhp)('proti inc/classes', () => {
    it('produkce, sklad, banka a obyvatelé budov jsou 1:1 s PHP', () => {
      const php = phpGameJson(`(function () {
        $m = new Mesto(); $u = new User(); $out = [];
        foreach (range(0, 30) as $l) {
          $out["produkce"][] = array_map(fn ($s) => $m->produkce($s, $l), range(1, 4));
          $out["sklad"][] = $m->sklad($l);
          $out["banka"][] = $u->banka($l);
          foreach (range(1, 11) as $b) $out["obyvatele"][] = $m->budova_obyvatele($b, $l);
        }
        return $out;
      })()`);
      expect({
        produkce: LEVELS.map(l => SUROVINA_IDS.map(s => produkce(s, l))),
        sklad: LEVELS.map(sklad),
        banka: LEVELS.map(banka),
        obyvatele: LEVELS.flatMap((l) => BUDOVA_IDS.map((b) => budovaObyvatele(b, l))),
      }).toStrictEqual(php);
    });

    it('cena, čas a spotřeba všech 11 budov sedí pro každou jejich úroveň', () => {
      const php = phpGameJson(`(function () {
        global $hodnoty;
        $m = new Mesto(); $out = [];
        foreach ($hodnoty["budovy"] as $b => $budova) {
          foreach (range(1, $budova["maximum"]) as $level) {
            $out[] = [
              array_map(fn ($s) => $m->budova_cena("surovina".$s, $b, $level), range(1, 4)),
              array_map(fn ($h) => $m->budova_cas($h, $b, $level), [${HLAVNI_LEVELS}]),
              $m->budova_spotreba($b, $level),
            ];
          }
        }
        return $out;
      })()`);
      const actual = BUDOVA_IDS.flatMap(id =>
        LEVELS.slice(1, HODNOTY.budovy[id].maximum + 1).map(l => [
          budovaCena(id, l), HLAVNI_LEVELS.map(h => budovaCas(h, id, l)), budovaSpotreba(id, l),
        ]),
      );
      expect(actual).toStrictEqual(php);
    });

    it('požadavky používají dokončené úrovně a spotřeba je součet obyvatel budov', () => {
      const php = phpGameJson(`(function () {
        $m = new Mesto(); $u = new User(); $out = [];
        $u->data = json_decode('${JSON.stringify(EMPTY_RESEARCH)}', true);
        foreach ([0, 3, 5] as $hlavni) {
          $m->data = json_decode('${JSON.stringify(EMPTY_CITY)}', true);
          $m->data["b1"] = $hlavni;
          $m->data["b7"] = $hlavni === 5 ? 5 : 0;
          $m->data["b4"] = $hlavni === 3 ? 1 : 0;
          $out[] = [$m->spotreba(), array_map(fn ($b) => $m->budova_pozadavky($b, $u), range(1, 11))];
        }
        return $out;
      })()`);
      expect([0, 3, 5].map(b1 => {
        const m = { ...EMPTY_CITY, b1, b7: b1 === 5 ? 5 : 0, b4: b1 === 3 ? 1 : 0 };
        return [spotreba(m), BUDOVA_IDS.map(id => budovaPozadavky(id, m, EMPTY_RESEARCH).every(p => p.aktualni >= p.nutna))];
      })).toStrictEqual(php);
    });

    it('dostupnost zohledňuje kapacitu a překryv rostoucích i klesajících zásob', () => {
      const php = phpGameJson(`(function () {
        $m = new Mesto(); $m->data = ["sklad" => 1000]; $out = [];
        foreach (json_decode('${JSON.stringify(DOSTUPNOST)}') as [$cena, $zasoby, $produkce]) {
          foreach (range(1, 4) as $i) {
            $m->{"surovina".$i} = $zasoby[$i-1];
            $m->data["surovina".$i."_produkce"] = $produkce[$i-1];
          }
          $out[] = [$m->dostupnost_sklad($cena), $m->dostupnost_surovin($cena)];
        }
        return $out;
      })()`);
      expect(DOSTUPNOST.map(([cena, zasoby, produkce]) => [
        dostupnostSklad(cena, 1000), dostupnostSurovin(cena, zasoby, produkce) ?? false,
      ])).toStrictEqual(php);
    });
  });
});
