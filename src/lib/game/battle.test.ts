import { describe, expect, it } from 'vitest';
import fixture from '../../../tests/fixtures/battle-php.json';
import { fightBattle } from './battle';

const army = (units: Record<string, number | undefined>) =>
  Object.fromEntries(Object.entries(units).filter((entry): entry is [string, number] => entry[1] !== undefined));

describe('Battle.php parity', () => {
  it.each(fixture.output)('$name', ({ side1, side2, luck, draws, result, usedDraws }) => {
    let cursor = 0;
    const randomInt = (min: number, max: number) => {
      const value = draws[cursor++] ?? 37123;
      expect(value).toBeGreaterThanOrEqual(min);
      expect(value).toBeLessThanOrEqual(max);
      return value;
    };
    expect(fightBattle(
      fixture.units, { id: 101, units: army(side1) }, { id: 202, units: army(side2) },
      { luck, randomInt },
    )).toEqual(result);
    expect(cursor).toBe(usedDraws);
  });

  it.each([-10, 0, 10])('replays a fixed luck value of %s without modifying the input armies', luck => {
    const attacker = { units: Object.freeze({ infantry: 10, tank: 5 }) };
    const defender = { units: Object.freeze({ infantry: 8, carrier: 4 }) };
    const first = fightBattle(fixture.units, attacker, defender, { luck });
    expect(fightBattle(fixture.units, attacker, defender, { luck })).toEqual(first);
  });
});
