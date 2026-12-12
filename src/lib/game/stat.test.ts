import { describe, expect, it } from 'vitest';
import { dosahneNaHranici, pravaStatu } from './stat';

describe('dosah pozvánky od hranice státu', () => {
    const hranice = { x: 10, y: 10 };
    const mapa = {
        pole: (x: number, y: number) => ({
            stat: x >= hranice.x && y >= hranice.y ? 3 : 0,
            hranice: x === hranice.x && y === hranice.y ? 1 : 0,
            dom: 0,
        }),
    };

    it('zahrnuje přesnou eukleidovskou vzdálenost 10', () => {
        expect(dosahneNaHranici([{ x: 4, y: 2 }], mapa, 3)).toBe(true);
        expect(dosahneNaHranici([{ x: 3, y: 2 }], mapa, 3)).toBe(false);
    });

    it('hledá u všech měst hráče a jen na hranici vlastního státu', () => {
        expect(dosahneNaHranici([{ x: 100, y: 100 }, { x: 20, y: 10 }], mapa, 3)).toBe(true);
        expect(dosahneNaHranici([{ x: 20, y: 20 }], mapa, 3)).toBe(false);
        expect(dosahneNaHranici([{ x: 10, y: 10 }], mapa, 4)).toBe(false);
        expect(dosahneNaHranici([], mapa, 3)).toBe(false);
    });
});

describe('práva státu', () => {
    it('hráč bez státu může založit stát a přijmout vlastní pozvánku', () => {
        expect(pravaStatu({ stat: 0, sp_all: 1 }, 0)).toEqual({
            zalozit: true, prijmout: true, spravovatPozvanky: false, opustit: false,
        });
    });

    it('jen správce vlastního státu může spravovat pozvánky a každý člen může odejít', () => {
        expect(pravaStatu({ stat: 3, sp_all: 1 }, 3)).toEqual({
            zalozit: false, prijmout: false, spravovatPozvanky: true, opustit: true,
        });
        expect(pravaStatu({ stat: 3, sp_all: 0 }, 3)).toEqual({
            zalozit: false, prijmout: false, spravovatPozvanky: false, opustit: true,
        });
        expect(pravaStatu({ stat: 3, sp_all: 1 }, 4)).toEqual({
            zalozit: false, prijmout: false, spravovatPozvanky: false, opustit: false,
        });
    });
});
