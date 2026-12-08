import { describe, expect, it } from 'vitest';
import { cenaObchodu, OBCHOD, obchodnici, potrebniObchodnici } from './obchod';

describe('tržiště', () => {
  it('prodej i nákup přepočte kurzem předlohy a zaokrouhlí dolů', () => {
    expect(cenaObchodu(OBCHOD.Prodej, 100)).toBe(80);
    expect(cenaObchodu(OBCHOD.Prodej, 99)).toBe(79);
    expect(cenaObchodu(OBCHOD.Nakup, 100)).toBe(125);
    expect(cenaObchodu(OBCHOD.Nakup, 99)).toBe(123);
  });

  it('počet obchodníků počítá z úrovně tržiště', () => {
    expect([0, 1, 2, 3, 4, 5].map(obchodnici)).toEqual([0, 1, 2, 4, 7, 10]);
  });

  it('počet potřebných obchodníků je zaokrouhlen nahoru podle nosnosti', () => {
    expect([0, 1, 1000, 1001, 2000, 2001].map(potrebniObchodnici)).toEqual([0, 1, 1, 2, 2, 3]);
  });
});
