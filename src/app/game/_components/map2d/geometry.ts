import { BLOK_MAX, BLOK_MIN, BLOK_SIZE, MAP_MAX, MAP_MIN } from '@/lib/game/mapGen';
import { blockKey, type BlockPosition } from '@/lib/game/mapBlocks';

export const MAX_ZOOM = 100;
export const MIN_ZOOM = 40;
export const ZOOM_STEP = 5;

export interface Camera {
    x: number;
    y: number;
    zoom: number;
}

export interface Viewport {
    width: number;
    height: number;
}

function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value));
}

export function centerCamera(x: number, y: number): Camera {
    return { x: x + 0.5, y: y + 0.5, zoom: MAX_ZOOM };
}

export function origin(camera: Camera, viewport: Viewport): BlockPosition {
    return {
        x: viewport.width / 2 - camera.x * camera.zoom,
        y: viewport.height / 2 + camera.y * camera.zoom,
    };
}

export function panCamera(camera: Camera, dx: number, dy: number): Camera {
    return {
        ...camera,
        x: clamp(camera.x - dx / camera.zoom, MAP_MIN, MAP_MAX + 1),
        y: clamp(camera.y + dy / camera.zoom, MAP_MIN, MAP_MAX + 1),
    };
}

export function zoomCamera(camera: Camera, delta: number, x: number, y: number, viewport: Viewport): Camera {
    const zoom = clamp(camera.zoom + delta, MIN_ZOOM, MAX_ZOOM);
    if (zoom === camera.zoom) return camera;
    const scale = 1 / camera.zoom - 1 / zoom;
    return {
        zoom,
        x: clamp(camera.x + (x - viewport.width / 2) * scale, MAP_MIN, MAP_MAX + 1),
        y: clamp(camera.y - (y - viewport.height / 2) * scale, MAP_MIN, MAP_MAX + 1),
    };
}

export function visibleBlocks(camera: Camera, viewport: Viewport): BlockPosition[] {
    if (viewport.width === 0 || viewport.height === 0) return [];
    const halfWidth = viewport.width / (2 * camera.zoom);
    const halfHeight = viewport.height / (2 * camera.zoom);
    const minX = Math.max(BLOK_MIN, Math.floor((camera.x - halfWidth) / BLOK_SIZE));
    const maxX = Math.min(BLOK_MAX, Math.floor((camera.x + halfWidth) / BLOK_SIZE));
    const minY = Math.max(BLOK_MIN, Math.floor((camera.y - halfHeight) / BLOK_SIZE));
    const maxY = Math.min(BLOK_MAX, Math.floor((camera.y + halfHeight) / BLOK_SIZE));
    const visible: BlockPosition[] = [];
    for (let y = maxY; y >= minY; y--) {
        for (let x = minX; x <= maxX; x++) visible.push({ x, y });
    }
    return visible;
}

/** Dlaždice ve sprite atlasu přesahují doprava, nahoru a dolů. */
export function paintSourceBlocks({ x, y }: BlockPosition): BlockPosition[] {
    const sources: BlockPosition[] = [];
    for (let sy = Math.min(BLOK_MAX, y + 1); sy >= Math.max(BLOK_MIN, y - 1); sy--) {
        for (let sx = Math.max(BLOK_MIN, x - 1); sx <= x; sx++) sources.push({ x: sx, y: sy });
    }
    return sources;
}

export function blockRequestKey(visible: readonly BlockPosition[]): string {
    const positions = new Set(visible.flatMap((position) => paintSourceBlocks(position).map(blockKey)));
    return [...positions].join(',');
}
