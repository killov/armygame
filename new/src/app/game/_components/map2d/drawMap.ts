import { blockKey, type BlockPosition, type MapBlock, type MapTile } from '@/lib/game/mapBlocks';
import { BLOK_SIZE } from '@/lib/game/mapGen';
import { origin, paintSourceBlocks, type Camera, type Viewport } from './geometry';

const TILE_PIXELS = 100;
const BLOCK_PIXELS = BLOK_SIZE * TILE_PIXELS;
const GRASS = '#72a645';
const WATER = '#20b2aa';
const OUTSIDE_WORLD = '#435536';
const MAX_RASTER_BLOCKS = 24;
const DIRECTIONS = [1, 2, 4, 8] as const;
const BORDER_EDGES = [
    [97, 0, 97, 100],
    [0, 97, 100, 97],
    [3, 0, 3, 100],
    [0, 3, 100, 3],
] as const;

interface RasterBlock {
    source: string;
    image: HTMLCanvasElement;
}

export type RasterCache = Map<string, RasterBlock>;

function localTile(tile: MapTile, block: BlockPosition) {
    return {
        x: (tile.x - block.x * BLOK_SIZE) * TILE_PIXELS,
        y: ((block.y + 1) * BLOK_SIZE - 1 - tile.y) * TILE_PIXELS,
    };
}

function drawBorder(ctx: CanvasRenderingContext2D, block: MapBlock, tile: MapTile, ownState: number) {
    if (!tile.hranice || !tile.stat) return;
    const { x, y } = localTile(tile, block);
    ctx.strokeStyle = tile.stat === ownState ? '#1644da' : `hsl(${(tile.stat * 137 + 223) % 360} 80% 34%)`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (const [i, mask] of DIRECTIONS.entries()) {
        if (!(tile.hranice & mask)) continue;
        const [x1, y1, x2, y2] = BORDER_EDGES[i];
        ctx.moveTo(x + x1, y + y1);
        ctx.lineTo(x + x2, y + y2);
    }
    ctx.stroke();
}

function drawSprite(ctx: CanvasRenderingContext2D, atlas: HTMLImageElement, tile: MapTile, block: MapBlock) {
    if (tile.typ !== 1 && tile.typ !== 2 && tile.typ !== 3) return;
    const atlasX = tile.typ === 1 ? 3680 + (tile.city?.tier ?? 0) * 230 : (tile.hrana & 15) * 230;
    const atlasY = tile.typ === 3 ? 200 : 0;
    const { x, y } = localTile(tile, block);
    ctx.drawImage(atlas, atlasX, atlasY, 230, 230, x, y - 75, 200, 200);
}

function rasterBlock(
    block: MapBlock,
    blocks: ReadonlyMap<string, MapBlock>,
    atlas: HTMLImageElement,
    ownState: number,
    cache: RasterCache,
): HTMLCanvasElement {
    const key = blockKey(block);
    const sources = paintSourceBlocks(block).map((position) => blocks.get(blockKey(position)));
    const source = `${ownState}:${sources.map((neighbor) => neighbor?.version ?? '-').join(',')}`;
    const existing = cache.get(key);
    cache.delete(key);
    if (existing?.source === source) {
        cache.set(key, existing);
        return existing.image;
    }

    const image = existing?.image ?? document.createElement('canvas');
    image.width = BLOCK_PIXELS;
    image.height = BLOCK_PIXELS;
    const ctx = image.getContext('2d')!;
    ctx.fillStyle = GRASS;
    ctx.fillRect(0, 0, BLOCK_PIXELS, BLOCK_PIXELS);
    ctx.fillStyle = WATER;
    for (const tile of block.tiles) {
        if (tile.typ !== 4) continue;
        const { x, y } = localTile(tile, block);
        ctx.fillRect(x, y, TILE_PIXELS, TILE_PIXELS);
    }

    const tiles = sources.flatMap((neighbor) => neighbor?.tiles ?? []).filter((tile) => {
        const { x, y } = localTile(tile, block);
        return x >= -TILE_PIXELS && x < BLOCK_PIXELS && y >= -TILE_PIXELS && y <= BLOCK_PIXELS;
    });
    tiles.sort((a, b) => b.y - a.y || a.x - b.x);
    for (const tile of tiles) drawSprite(ctx, atlas, tile, block);
    for (const tile of block.tiles) drawBorder(ctx, block, tile, ownState);

    cache.set(key, { source, image });
    return image;
}

export function drawMap(
    canvas: HTMLCanvasElement,
    atlas: HTMLImageElement,
    camera: Camera,
    viewport: Viewport,
    visible: BlockPosition[],
    blocks: ReadonlyMap<string, MapBlock>,
    ownState: number,
    cache: RasterCache,
) {
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(viewport.width * pixelRatio);
    const height = Math.round(viewport.height * pixelRatio);
    if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    ctx.fillStyle = OUTSIDE_WORLD;
    ctx.fillRect(0, 0, viewport.width, viewport.height);
    const offset = origin(camera, viewport);
    const size = camera.zoom * BLOK_SIZE;
    for (const position of visible) {
        const left = Math.round(offset.x + position.x * size);
        const top = Math.round(offset.y - (position.y + 1) * size);
        const block = blocks.get(blockKey(position));
        if (block) {
            const image = rasterBlock(block, blocks, atlas, ownState, cache);
            ctx.drawImage(image, left, top, size, size);
        } else {
            ctx.fillStyle = GRASS;
            ctx.fillRect(left, top, size, size);
        }
    }
    const capacity = Math.max(MAX_RASTER_BLOCKS, visible.length);
    while (cache.size > capacity) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) cache.delete(oldest);
    }
}
