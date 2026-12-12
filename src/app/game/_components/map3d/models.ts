import { Group, InstancedMesh, Mesh, MeshStandardMaterial, Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { MapTile } from '@/lib/game/mapBlocks';
import { noise, tileCenter } from './terrain';

const CITIES = ['city-xs', 'city-s', 'city-m', 'city-l', 'city-xl'] as const;
const TREES = ['tree-1', 'tree-2'] as const;
type Model = typeof CITIES[number] | typeof TREES[number];

function disposeModel(scene: Group) {
    scene.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => material.dispose());
    });
}

export function createModels() {
    const loader = new GLTFLoader();
    const requests = new Map<Model, Promise<Group>>();
    const abort = new AbortController();
    const ownRoof = new MeshStandardMaterial({ color: 0x5080ff, roughness: 0.8 });
    const otherRoof = new MeshStandardMaterial({ color: 0xba6240, roughness: 0.8 });

    function load(model: Model) {
        const cached = requests.get(model);
        if (cached) return cached;
        const request = fetch(`/map3d/${model}.glb`, { signal: abort.signal }).then(async (response) => {
            if (!response.ok) throw new Error(`Map model failed to load: ${model}`);
            return (await loader.parseAsync(await response.arrayBuffer(), '/map3d/')).scene;
        });
        requests.set(model, request);
        return request;
    }

    async function add(group: Group, tiles: MapTile[], ownState: number, active: () => boolean) {
        const batches = new Map<string, { model: Model; roof?: MeshStandardMaterial; transforms: Object3D[] }>();
        function batch(model: Model, transform: Object3D, roof?: MeshStandardMaterial) {
            const key = `${model}:${roof?.id ?? ''}`;
            let entry = batches.get(key);
            if (!entry) {
                entry = { model, roof, transforms: [] };
                batches.set(key, entry);
            }
            transform.updateMatrix();
            entry.transforms.push(transform);
        }

        for (const tile of tiles) {
            const { x, z } = tileCenter(tile.x, tile.y);
            if (tile.city) {
                const transform = new Object3D();
                transform.position.set(x + 0.2, 0, z + 0.1);
                transform.scale.set(0.7, 7, 0.7);
                transform.rotation.y = Math.sin(tile.x * 2 + (tile.y * 4) % 50) * Math.PI;
                const roof = ownState !== 0 && tile.stat === ownState ? ownRoof : otherRoof;
                batch(CITIES[tile.city.modelTier ?? tile.city.tier], transform, roof);
            } else if (tile.typ === 2) {
                for (let index = 0; index < 4; index++) {
                    const seed = noise(tile.x + index, tile.y - index);
                    const offset = noise(tile.x - index, tile.y + index) - 0.5;
                    const transform = new Object3D();
                    transform.position.set(x + (index % 2 - 0.5) * 2.5 + offset, 0, z + (Math.floor(index / 2) - 0.5) * 2.5 + seed - 0.5);
                    transform.rotation.y = seed * Math.PI * 2;
                    transform.scale.setScalar(0.85 + seed * 0.25);
                    batch(TREES[index % 2], transform);
                }
            }
        }

        await Promise.all([...batches.values()].map(async ({ model, transforms, roof }) => {
            const template = await load(model);
            if (!active()) return;
            template.updateMatrixWorld(true);
            template.traverse((object) => {
                if (!(object instanceof Mesh)) return;
                const material = roof && !Array.isArray(object.material) && /^strechy/i.test(object.material.name)
                    ? roof : object.material;
                const instances = new InstancedMesh(object.geometry, material, transforms.length);
                const matrix = object.matrixWorld.clone();
                transforms.forEach((transform, index) => {
                    instances.setMatrixAt(index, matrix.multiplyMatrices(transform.matrix, object.matrixWorld));
                });
                instances.instanceMatrix.needsUpdate = true;
                instances.castShadow = true;
                instances.receiveShadow = true;
                group.add(instances);
            });
        }));
    }

    function dispose() {
        abort.abort();
        for (const promise of requests.values()) void promise.then(disposeModel, () => undefined);
        ownRoof.dispose();
        otherRoof.dispose();
    }

    return { add, dispose };
}
