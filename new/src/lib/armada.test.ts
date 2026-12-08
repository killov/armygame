import { describe, expect, it } from 'vitest';
import { jednotkaCas, jednotkaCena, jednotkaPozadavky, jednotkyMax } from './armyData';
import { nazevBudovy } from './game/lang';
import { pechotniSpotreba, VYZKUM_IDS, type UrovneBudov, type UrovneVyzkumu } from './game/vzorce';
import { vyzkumCas, vyzkumCena, vyzkumPozadavky } from './vyzkumData';

const budovy: UrovneBudov = {
  b1: 1, b2: 0, b3: 0, b4: 0, b5: 0, b6: 0, b7: 1, b8: 0, b9: 0, b10: 1, b11: 1,
};
const vyzkumy: UrovneVyzkumu = { v1: 0, v2: 0, v3: 0, v4: 0, v5: 0 };

describe('výzkum hráče', () => {
  it.each(VYZKUM_IDS)('výzkum %d zaokrouhluje ceny a zohledňuje úroveň laboratoře', id => {
    expect(vyzkumCena(id, 0)).toBe(100);
    expect(vyzkumCena(id, 3)).toBe(338);
    expect(vyzkumCas(id, 0, 1)).toBe(60);
    expect(vyzkumCas(id, 2, 1)).toBe(135);
    expect(vyzkumCas(id, 2, 20)).toBe(66);
  });

  it('ověřuje budovy i hráčův předchozí výzkum', () => {
    expect(vyzkumPozadavky(2, { ...budovy, b1: 0, b7: 0 }, vyzkumy)).toEqual([
      `${nazevBudovy(1)}, úroveň 1`, `${nazevBudovy(7)}, úroveň 1`, 'Průzkum, úroveň 1',
    ]);
    expect(vyzkumPozadavky(2, budovy, { ...vyzkumy, v3: 1 })).toEqual([]);
  });
});

describe('výzkum jednotek a výcvik', () => {
  it('používá čtyři ceny a odlišné časy pro výzkum a výcvik', () => {
    expect(jednotkaCena(3, true)).toEqual([0, 100, 0, 100]);
    expect(jednotkaCena(8, false)).toEqual([0, 100, 100, 0]);
    expect(jednotkaCas(3, 1, true)).toBe(30);
    expect(jednotkaCas(3, 1, false)).toBe(10);
    expect(jednotkaCas(8, 10, true)).toBe(63);
    expect(jednotkaCas(8, 10, false)).toBe(63);
  });

  it('požaduje správnou místní budovu a požadovaný hráčův výzkum', () => {
    expect(jednotkaPozadavky(1, { ...budovy, b10: 0 }, vyzkumy)).toEqual([
      `${nazevBudovy(10)}, úroveň 1`, 'Taktika, úroveň 1',
    ]);
    expect(jednotkaPozadavky(1, budovy, { ...vyzkumy, v1: 1 })).toEqual([]);
    expect(jednotkaPozadavky(5, { ...budovy, b11: 0 }, vyzkumy)).toEqual([
      `${nazevBudovy(11)}, úroveň 1`,
    ]);
  });

  it('maximum omezuje zásobami a u pěchoty i zbývající populací', () => {
    expect(jednotkyMax(1, [0, 699, 0, 399], 10)).toBe(3);
    expect(jednotkyMax(1, [0, 699, 0, 699], 2)).toBe(2);
    expect(jednotkyMax(1, [0, 699, 0, -1], 10)).toBe(0);
    expect(jednotkyMax(1, [0, 699, 0, 699], 0)).toBe(0);
    expect(jednotkyMax(8, [0, 399, 299, -1], 0)).toBe(2);
    expect(pechotniSpotreba(1)).toBe(1);
    expect(pechotniSpotreba(8)).toBe(0);
  });
});
