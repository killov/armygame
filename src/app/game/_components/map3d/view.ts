import { OrthographicCamera, Plane, Raycaster, Vector2, Vector3 } from 'three';
import { blockKey, type BlockPosition } from '@/lib/game/mapBlocks';
import { BLOK_MAX, BLOK_MIN, BLOK_SIZE } from '@/lib/game/mapGen';
import type { Viewport } from '../map2d/geometry';
import { TILE_SIZE } from './terrain';

const PREFETCH = 1.18;

export function createProjection(camera: OrthographicCamera) {
    const raycaster = new Raycaster();
    const ground = new Plane(new Vector3(0, 1, 0));
    const point = new Vector3();
    const ndc = new Vector2();

    function ray(x: number, y: number) {
        raycaster.setFromCamera(ndc.set(x, y), camera);
        return raycaster;
    }

    function groundPoint(x: number, y: number) {
        return ray(x, y).ray.intersectPlane(ground, point);
    }

    function visibleBlocks(): BlockPosition[] {
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (const [x, y] of [[-PREFETCH, PREFETCH], [PREFETCH, PREFETCH], [PREFETCH, -PREFETCH], [-PREFETCH, -PREFETCH]]) {
            const intersection = groundPoint(x, y);
            if (!intersection) continue;
            const tx = intersection.x / (BLOK_SIZE * TILE_SIZE);
            const ty = -intersection.z / (BLOK_SIZE * TILE_SIZE);
            minX = Math.min(minX, tx);
            maxX = Math.max(maxX, tx);
            minY = Math.min(minY, ty);
            maxY = Math.max(maxY, ty);
        }
        const visible: BlockPosition[] = [];
        for (let y = Math.max(BLOK_MIN, Math.floor(minY)); y <= Math.min(BLOK_MAX, Math.floor(maxY)); y++) {
            for (let x = Math.max(BLOK_MIN, Math.floor(minX)); x <= Math.min(BLOK_MAX, Math.floor(maxX)); x++) {
                visible.push({ x, y });
            }
        }
        return visible;
    }

    function screen(x: number, y: number, z: number, viewport: Viewport) {
        point.set(x, y, z).project(camera);
        return { left: (point.x + 1) * viewport.width / 2, top: (1 - point.y) * viewport.height / 2 };
    }

    return { ray, visibleBlocks, screen };
}

export function terrainSource(blocks: ReadonlyMap<string, { version: number }>, { x, y }: BlockPosition): string {
    const versions: string[] = [];
    for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
            versions.push(String(blocks.get(blockKey({ x: x + dx, y: y + dy }))?.version ?? '-'));
        }
    }
    return versions.join(':');
}
