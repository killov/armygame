import { describe, expect, it } from 'vitest';
import { najdiTrasu, type PoleTrasy } from './trasa';

const start = { x: 0, y: 0 };
const cil = { x: 4, y: 2 };
const teren: PoleTrasy[] = [
  { x: 1, y: 1, typ: 3 }, { x: 2, y: 1, typ: 2 },
  { x: 3, y: 2, typ: 3 }, { x: 4, y: 2, typ: 2 },
];

// Očekávané trasy a průběžné vzdálenosti z původního Pohyb.php.
describe('trasa podle PHP', () => {
  it('na rovině řeší shodu skóre ve stejném pořadí', () => {
    expect(najdiTrasu(start, cil, [])).toEqual([[1, 0, 10], [2, 0, 20], [3, 1, 34], [4, 2, 48]]);
  });

  it('přičítá cenu cílového terénu a počítá návrat samostatně', () => {
    expect(najdiTrasu(start, cil, teren)).toEqual([[1, 0, 10], [2, 0, 20], [3, 1, 34], [4, 2, 62]]);
    expect(najdiTrasu(cil, start, teren)).toEqual([[3, 1, 14], [2, 0, 28], [1, 0, 38], [0, 0, 48]]);
  });

  it('obchází drahá pole i na záporných souřadnicích', () => {
    const kopce = [-1, 0, 1].map(n => ({ x: n, y: n, typ: 3 }));
    expect(najdiTrasu({ x: -2, y: -2 }, { x: 2, y: 2 }, kopce)).toEqual([
      [-1, -2, 10], [0, -1, 24], [1, 0, 38], [2, 1, 52], [2, 2, 62],
    ]);
  });

  it('pro stejné souřadnice vrací prázdnou trasu', () => {
    expect(najdiTrasu(start, start, [])).toEqual([]);
  });
});
