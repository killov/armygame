import { BLOK_MAX, BLOK_MIN, BLOK_SIZE } from './mapGen';

export interface BlockPosition {
    x: number;
    y: number;
}

export interface BlockQuery extends BlockPosition {
    version: number | null;
}

export interface MapTile {
    x: number;
    y: number;
    typ: number;
    hrana: number;
    stat: number;
    hranice: number;
    city: { id: number; name: string; tier: number; modelTier: number } | null;
}

export interface MapBlock extends BlockPosition {
    version: number;
    tiles: MapTile[];
    states: Record<number, string>;
}

export const MAX_BLOCK_REQUEST = 64;

export function blockKey({ x, y }: BlockPosition): string {
    return `${x}:${y}`;
}

export function tileBlock(x: number, y: number): BlockPosition {
    return { x: Math.floor(x / BLOK_SIZE), y: Math.floor(y / BLOK_SIZE) };
}

function isBlockCoordinate(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value >= BLOK_MIN && value <= BLOK_MAX;
}

export function parseBlockQuery(value: unknown): BlockQuery[] | null {
    if (!Array.isArray(value) || value.length < 1 || value.length > MAX_BLOCK_REQUEST) return null;

    const blocks = new Map<string, BlockQuery>();
    for (const entry of value) {
        if (!entry || typeof entry !== 'object') return null;
        const { x, y, version } = entry;
        if (!isBlockCoordinate(x) || !isBlockCoordinate(y)) return null;
        if (version !== null && (!Number.isSafeInteger(version) || version < 0)) return null;
        const query = { x, y, version };
        const key = blockKey(query);
        if (blocks.has(key)) return null;
        blocks.set(key, query);
    }

    return [...blocks.values()];
}

export function citySpriteTier(population: number): number {
    return Math.max(0, Math.min(4, Math.floor(population / 100)));
}

export function cityModelTier(population: number): number {
    const tier = [20, 50, 80, 115].findIndex((limit) => population < limit);
    return tier === -1 ? 4 : tier;
}
