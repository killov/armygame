import {
    BufferGeometry, Color, Float32BufferAttribute, Group, LineBasicMaterial, LineSegments,
    Mesh, MeshLambertMaterial, PlaneGeometry, Vector2,
} from 'three';
import type { MapBlock, MapTile } from '@/lib/game/mapBlocks';
import { BLOK_SIZE } from '@/lib/game/mapGen';

export const TILE_SIZE = 5;
export const GRASS = 0x72a645;
const BLOCK_SIZE = BLOK_SIZE * TILE_SIZE;
const SUBDIVISIONS = BLOK_SIZE * 4;
const WATER_LEVEL = -0.25;
type TileLookup = (x: number, y: number) => MapTile | undefined;

export function tileCenter(x: number, y: number) {
    return { x: (x + 0.5) * TILE_SIZE, z: -(y + 0.5) * TILE_SIZE };
}

export function noise(x: number, y: number) {
    const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
    return n - Math.floor(n);
}

export function terrainHeight(worldX: number, worldZ: number, getTile: TileLookup): number {
    const x = worldX / TILE_SIZE;
    const y = -worldZ / TILE_SIZE;
    const tile = getTile(Math.floor(x), Math.floor(y));
    if (tile?.typ === 1) return 0;
    let mountain = 0;
    let lake = 0;
    for (let ty = Math.floor(y - 0.5); ty <= Math.floor(y + 0.5); ty++) {
        for (let tx = Math.floor(x - 0.5); tx <= Math.floor(x + 0.5); tx++) {
            const source = getTile(tx, ty);
            if (source?.typ !== 3 && source?.typ !== 4) continue;
            const dx = x - tx - 0.5;
            const dy = y - ty - 0.5;
            const horizontalEdge = dx < 0 ? 4 : 1;
            const verticalEdge = dy < 0 ? 2 : 8;
            const rx = source.hrana & horizontalEdge ? 0.5 : 1;
            const ry = source.hrana & verticalEdge ? 0.5 : 1;
            const influence = Math.max(0, 1 - Math.abs(dx) / rx) * Math.max(0, 1 - Math.abs(dy) / ry);
            if (source.typ === 3) mountain += influence * (2.1 + noise(tx, ty) * 0.9);
            else lake += influence * 1.4;
        }
    }
    const roughness = (noise(x, y) - 0.5) * 0.45;
    return mountain * (1 + roughness) - lake;
}

function terrainGeometry(block: MapBlock, getTile: TileLookup) {
    const startX = block.x * BLOCK_SIZE;
    const startZ = -(block.y + 1) * BLOCK_SIZE;
    const step = BLOCK_SIZE / SUBDIVISIONS;
    const vertices: number[][] = [];
    for (let row = 0; row <= SUBDIVISIONS; row++) {
        for (let col = 0; col <= SUBDIVISIONS; col++) {
            const x = startX + col * step;
            const z = startZ + row * step;
            vertices.push([x, terrainHeight(x, z, getTile), z]);
        }
    }

    const positions: number[] = [];
    const colors: number[] = [];
    const color = new Color();
    function triangle(a: number, b: number, c: number) {
        const height = (vertices[a][1] + vertices[b][1] + vertices[c][1]) / 3;
        color.setHex(height > 1.55 ? 0xababab : height > 0.9 ? 0x555555 : Math.abs(height) > 0.13 ? 0x518423 : GRASS);
        for (const index of [a, b, c]) {
            positions.push(...vertices[index]);
            colors.push(color.r, color.g, color.b);
        }
    }
    for (let row = 0; row < SUBDIVISIONS; row++) {
        for (let col = 0; col < SUBDIVISIONS; col++) {
            const a = row * (SUBDIVISIONS + 1) + col;
            const b = a + 1;
            const c = a + SUBDIVISIONS + 1;
            const d = c + 1;
            triangle(a, c, b);
            triangle(b, c, d);
        }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    return geometry;
}

const corners = [new Vector2(1, -1), new Vector2(1, 1), new Vector2(-1, 1), new Vector2(-1, -1)];
const BORDER_RADIUS = TILE_SIZE * 0.49;

function borderGeometry(tiles: MapTile[], ownState: number, getTile: TileLookup) {
    const positions: number[] = [];
    const colors: number[] = [];
    const color = new Color();
    const point = new Vector2();
    for (const tile of tiles) {
        if (!tile.hranice || !tile.stat) continue;
        const own = tile.stat === ownState;
        color.setHex(own ? 0x2222ee : 0xba392b);
        const center = tileCenter(tile.x, tile.y);
        function vertex(p: Vector2) {
            const x = center.x + p.x * BORDER_RADIUS;
            const z = center.z + p.y * BORDER_RADIUS;
            positions.push(x, terrainHeight(x, z, getTile) + 0.14, z);
            colors.push(color.r, color.g, color.b);
        }
        for (let edge = 0; edge < 4; edge++) {
            if (!(tile.hranice & (1 << edge))) continue;
            const start = corners[edge];
            const end = corners[(edge + 1) % 4];
            const turn = corners[(edge + 3) % 4].clone().sub(start);
            const roundStart = tile.hranice & (1 << ((edge + 3) % 4));
            const roundEnd = tile.hranice & (1 << ((edge + 1) % 4));
            function at(t: number) {
                if (roundStart && t < 0.5) {
                    const u = t * 2;
                    point.copy(start).lerp(end, 0.5 * u * u).addScaledVector(turn, 0.5 * (1 - u) ** 2);
                } else {
                    point.copy(start).lerp(end, t);
                }
                return point;
            }
            const limit = roundEnd ? 4 : 8;
            for (let segment = 0; segment < limit; segment++) {
                if (!own && segment % 4 === 3) continue;
                vertex(at(segment / 8));
                vertex(at((segment + 1) / 8));
            }
        }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    return geometry;
}

export function createTerrainMaterials() {
    return {
        ground: new MeshLambertMaterial({ vertexColors: true }),
        water: new MeshLambertMaterial({ color: 0x20b2aa }),
        borders: new LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8 }),
    };
}

export function buildTerrain(block: MapBlock, getTile: TileLookup, ownState: number, materials: ReturnType<typeof createTerrainMaterials>) {
    const group = new Group();
    const ground = new Mesh(terrainGeometry(block, getTile), materials.ground);
    ground.receiveShadow = true;
    ground.castShadow = block.tiles.some(({ typ }) => typ === 3);
    group.add(ground);
    if (block.tiles.some(({ typ }) => typ === 4)) {
        const water = new Mesh(new PlaneGeometry(BLOCK_SIZE, BLOCK_SIZE), materials.water);
        const center = tileCenter((block.x + 0.5) * BLOK_SIZE - 0.5, (block.y + 0.5) * BLOK_SIZE - 0.5);
        water.rotation.x = -Math.PI / 2;
        water.position.set(center.x, WATER_LEVEL, center.z);
        water.receiveShadow = true;
        group.add(water);
    }
    if (block.tiles.some(({ hranice }) => hranice)) {
        group.add(new LineSegments(borderGeometry(block.tiles, ownState, getTile), materials.borders));
    }
    return { group, ground };
}
