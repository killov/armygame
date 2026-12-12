export type Souradnice = { x: number; y: number };
export type KrokTrasy = [x: number, y: number, vzdalenost: number];
export type PoleTrasy = Souradnice & { typ: number };

const sousede = [[0, 1, 10], [0, -1, 10], [1, 0, 10], [-1, 0, 10],
  [1, 1, 14], [1, -1, 14], [-1, 1, 14], [-1, -1, 14]];

export function oblastTrasy(start: Souradnice, cil: Souradnice) {
  return {
    x: { gte: Math.min(start.x, cil.x) - 5, lte: Math.max(start.x, cil.x) + 5 },
    y: { gte: Math.min(start.y, cil.y) - 5, lte: Math.max(start.y, cil.y) + 5 },
  };
}

type Uzel = { x: number; y: number; g: number; f: number; sloupec: number; radek: number };

function pred(a: Uzel, b: Uzel): boolean {
  // PHP prochází v pořadí vložení sloupců, uvnitř sloupce v pořadí vložení řádků.
  return a.f < b.f || (a.f === b.f && (
    a.sloupec < b.sloupec || (a.sloupec === b.sloupec && a.radek < b.radek)
  ));
}

class Fronta {
  private readonly halda: Uzel[] = [];

  vloz(uzel: Uzel) {
    let i = this.halda.length;
    this.halda.push(uzel);
    while (i > 0) {
      const rodic = (i - 1) >> 1;
      if (!pred(uzel, this.halda[rodic])) break;
      this.halda[i] = this.halda[rodic];
      i = rodic;
    }
    this.halda[i] = uzel;
  }

  odeber(): Uzel | undefined {
    const prvni = this.halda[0];
    const posledni = this.halda.pop();
    if (!posledni || this.halda.length === 0) return prvni;
    let i = 0;
    while (2 * i + 1 < this.halda.length) {
      let dite = 2 * i + 1;
      if (dite + 1 < this.halda.length && pred(this.halda[dite + 1], this.halda[dite])) dite++;
      if (!pred(this.halda[dite], posledni)) break;
      this.halda[i] = this.halda[dite];
      i = dite;
    }
    this.halda[i] = posledni;
    return prvni;
  }
}

const klic = (x: number, y: number) => `${x},${y}`;

/** Pohyb.php včetně volby uzlu při shodě a zpětného výběru souseda s nejnižším g. */
export function najdiTrasu(start: Souradnice, cil: Souradnice, pole: readonly PoleTrasy[]): KrokTrasy[] {
  if (start.x === cil.x && start.y === cil.y) return [];
  const oblast = oblastTrasy(start, cil);
  const teren = new Map<string, number>();
  for (const { x, y, typ } of pole) {
    if (x >= oblast.x.gte && x <= oblast.x.lte && y >= oblast.y.gte && y <= oblast.y.lte) {
      teren.set(klic(x, y), typ === 2 || typ === 3 ? typ : 1);
    }
  }
  const sloupce = new Map<number, number>();
  const otevrene = new Map<string, Uzel>();
  const uzavrene = new Map<string, Uzel>();
  const fronta = new Fronta();
  let radek = 0;

  function pridej(x: number, y: number, g: number) {
    const key = klic(x, y);
    if (uzavrene.has(key)) return;
    const f = g + Math.sqrt((x - cil.x) ** 2 + (y - cil.y) ** 2);
    const predchozi = otevrene.get(key);
    if (predchozi && predchozi.f <= f) return;
    if (!sloupce.has(x)) sloupce.set(x, sloupce.size);
    const uzel = { x, y, g, f, sloupec: sloupce.get(x)!, radek: predchozi?.radek ?? radek++ };
    otevrene.set(key, uzel);
    fronta.vloz(uzel);
  }

  pridej(start.x, start.y, 0);
  let uzel: Uzel | undefined;
  while ((uzel = fronta.odeber())) {
    const key = klic(uzel.x, uzel.y);
    if (otevrene.get(key) !== uzel) continue;
    if (uzel.x === cil.x && uzel.y === cil.y) break;
    for (const [dx, dy, cena] of sousede) {
      const x = uzel.x + dx;
      const y = uzel.y + dy;
      pridej(x, y, uzel.g + cena * (teren.get(klic(x, y)) ?? 1));
    }
    otevrene.delete(key);
    uzavrene.set(key, uzel);
  }

  const trasa: KrokTrasy[] = [];
  while (uzel && (uzel.x !== start.x || uzel.y !== start.y)) {
    const { x, y, g } = uzel;
    trasa.push([x, y, g]);
    uzel = undefined;
    for (const [dx, dy] of sousede) {
      const soused = uzavrene.get(klic(x + dx, y + dy));
      if (soused && (!uzel || soused.g < uzel.g)) uzel = soused;
    }
  }
  return trasa.reverse();
}
