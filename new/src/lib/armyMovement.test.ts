import { describe, expect, it } from 'vitest';
import { casVypravy, parametryVypravy, poctyJednotek } from './armyData';

describe('parametry výpravy', () => {
  it('sčítá nákladní kapacitu všech vybraných jednotek', () => {
    expect(parametryVypravy(poctyJednotek([1, 0, 3, 0, 0, 0, 0, 2])))
      .toEqual({ nosnost: 90, minutNaPole: 10 });
  });

  it('použije nejpomalejší vozidlo, když všechna pěchota jede', () => {
    expect(parametryVypravy(poctyJednotek([4, 0, 0, 0, 1])))
      .toEqual({ nosnost: 0, minutNaPole: 4 });
    expect(casVypravy(14, 4)).toBe(336);
  });

  it('při nedostatku míst použije nejpomalejší pěchotu', () => {
    expect(parametryVypravy(poctyJednotek([4, 1, 0, 0, 1])).minutNaPole).toBe(12);
  });

  it('prázdný oddíl nemá kapacitu ani rychlost', () => {
    expect(parametryVypravy(poctyJednotek([]))).toEqual({ nosnost: 0, minutNaPole: 0 });
  });
});
