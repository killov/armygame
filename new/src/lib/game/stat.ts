import { MAP_MAX, MAP_MIN } from './mapGen';
import type { MapaStatu } from './mapaStatu';

type Pozice = { x: number; y: number };
type Clenstvi = { stat: number; sp_all: number };

export const MAX_VZDALENOST_POZVANKY = 10;

export function pravaStatu(hrac: Clenstvi, stat: number) {
    const jeClen = stat > 0 && hrac.stat === stat;
    return {
        zalozit: hrac.stat === 0,
        prijmout: hrac.stat === 0,
        spravovatPozvanky: jeClen && hrac.sp_all === 1,
        opustit: jeClen,
    };
}

export function dosahneNaHranici(mesta: readonly Pozice[], mapa: MapaStatu, stat: number): boolean {
    const max = MAX_VZDALENOST_POZVANKY;
    for (const mesto of mesta) {
        const xMin = Math.max(MAP_MIN, mesto.x - max);
        const xMax = Math.min(MAP_MAX, mesto.x + max);
        const yMin = Math.max(MAP_MIN, mesto.y - max);
        const yMax = Math.min(MAP_MAX, mesto.y + max);
        for (let x = xMin; x <= xMax; x++) {
            for (let y = yMin; y <= yMax; y++) {
                if ((mesto.x - x) ** 2 + (mesto.y - y) ** 2 > max ** 2) continue;
                const pole = mapa.pole(x, y);
                if (pole.stat === stat && pole.hranice > 0) return true;
            }
        }
    }
    return false;
}

export function idStatuNeboPozvanky(hodnota: unknown): number | null {
    if (typeof hodnota !== 'string' || !/^\d+$/.test(hodnota)) return null;
    const id = Number(hodnota);
    return id > 0 && id <= 2_147_483_647 ? id : null;
}
