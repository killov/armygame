export interface BattleUnit {
  attack: number;
  shield: number;
  health: number;
}

export type BattleArmy = Readonly<Record<string, number>>;

interface BattleSide {
  units: BattleArmy;
  id?: number;
}

interface BattleRound {
  round: number;
  side1: BattleArmy;
  side2: BattleArmy;
}

interface BattleResult {
  winner: 1 | 2 | null;
  winnerId: number | null;
  luck: number;
  log: BattleRound[];
}

interface BattleOptions {
  luck?: number;
  randomInt?: (min: number, max: number) => number;
}

const randomInteger = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));

function seededInteger(luck: number) {
  let state = luck >>> 0;
  return (min: number, max: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return min + Math.floor(state / 0x100000000 * (max - min + 1));
  };
}

function calculatePower(units: BattleArmy, definitions: Readonly<Record<string, BattleUnit>>): BattleUnit {
  const power = { attack: 0, shield: 0, health: 0 };
  for (const [name, count] of Object.entries(units)) {
    const unit = definitions[name];
    power.attack += unit.attack * count;
    power.shield += unit.shield * count;
    power.health += unit.health * count;
  }
  return power;
}

function defenseBonus(initialShield: number, round: number): number {
  return Math.floor(initialShield / (2.5 * (1 + Math.log(round * 1.1))));
}

function selectCasualty(units: Record<string, number>, draw: number): string | undefined {
  const entries = Object.entries(units);
  const total = entries.reduce((sum, [, count]) => sum + count, 0);
  if (total <= 0) return;

  let ratio = 0;
  for (const [name, count] of entries) {
    const nextRatio = ratio + count / total;
    // Battle.php excludes both endpoints of every interval.
    if (draw > ratio && draw < nextRatio) return name;
    ratio = nextRatio;
  }
}

function resolveDamage(
  units: Record<string, number>,
  definitions: Readonly<Record<string, BattleUnit>>,
  initialPower: BattleUnit,
  health: number,
  luck: number,
  randomInt: NonNullable<BattleOptions['randomInt']>,
): BattleUnit {
  // PHP starts each casualty calculation from the original aggregate.
  let power = initialPower;
  const adjustedHealth = health + health * luck / 300;
  if (adjustedHealth <= power.health) health = adjustedHealth;

  let lastUnit: string | undefined;
  while (health + 8 < power.health) {
    const unit = selectCasualty(units, randomInt(0, 100000) / 100000);
    if (!unit || unit === '0') {
      if (power.health > 0 && lastUnit) {
        units[lastUnit]++;
        power = calculatePower(units, definitions);
      }
      break;
    }

    units[unit]--;
    power = calculatePower(units, definitions);
    lastUnit = unit;
  }
  return power;
}

export function fightBattle(
  definitions: Readonly<Record<string, BattleUnit>>,
  attacker: BattleSide,
  defender: BattleSide,
  options: BattleOptions = {},
): BattleResult {
  const randomInt = options.randomInt ?? (options.luck === undefined ? randomInteger : seededInteger(options.luck));
  // PHP's falsey-zero branch takes a random luck draw, even when passed 0.
  const luck = options.luck || randomInt(-20, 20);
  const side1 = { ...attacker.units };
  const side2 = { ...defender.units };
  const initial1 = calculatePower(side1, definitions);
  const initial2 = calculatePower(side2, definitions);
  let power1 = initial1;
  let power2 = initial2;
  let winner: BattleResult['winner'] = null;
  const log: BattleRound[] = [];

  for (let round = 1; round <= 5; round++) {
    const remainingShield1 = power1.shield - power2.attack;
    const remainingShield2 = power2.shield - power1.attack;
    const health1 = power1.health + Math.min(0, remainingShield1);
    const health2 = power2.health + Math.min(0, remainingShield2);

    power1 = {
      ...resolveDamage(side1, definitions, initial1, health1, -luck, randomInt),
      shield: Math.max(0, remainingShield1) + defenseBonus(initial1.shield, round),
    };
    power2 = {
      ...resolveDamage(side2, definitions, initial2, health2, luck, randomInt),
      shield: Math.max(0, remainingShield2) + defenseBonus(initial2.shield, round),
    };
    log.push({ round, side1: { ...side1 }, side2: { ...side2 } });

    if (power1.health <= 0 || power2.health <= 0) {
      if (power1.health > 0) winner = 1;
      if (power2.health > 0) winner = 2;
      break;
    }
  }

  const winnerId = winner === 1 ? attacker.id : winner === 2 ? defender.id : null;
  return { winner, winnerId: winnerId ?? null, luck, log };
}
