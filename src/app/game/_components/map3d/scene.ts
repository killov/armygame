import {
    Color, DirectionalLight, Group, HemisphereLight, InstancedMesh, LineSegments, Mesh,
    MOUSE, OrthographicCamera, PCFShadowMap, Scene, TOUCH, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { blockKey, type MapBlock, type MapTile } from '@/lib/game/mapBlocks';
import { MAP_MAX, MAP_MIN } from '@/lib/game/mapGen';
import { MAX_ZOOM, MIN_ZOOM, type Camera, type Viewport } from '../map2d/geometry';
import type { MapSurfaceProps } from '../mapSurface';
import { createModels } from './models';
import { buildTerrain, createTerrainMaterials, GRASS, TILE_SIZE, tileCenter } from './terrain';
import { createProjection, terrainSource } from './view';

export interface Labels {
    cities: { city: NonNullable<MapTile['city']>; x: number; y: number; left: number; top: number }[];
    states: { id: number; name: string; left: number; top: number }[];
}

interface SceneProps extends MapSurfaceProps {
    onBlockRequest: (keys: string) => void;
}

function tileIndex(x: number, y: number) {
    return (y - MAP_MIN) * (MAP_MAX - MAP_MIN + 1) + x - MAP_MIN;
}

function disposeBlock(group: Group) {
    group.traverse((object) => {
        if (object instanceof InstancedMesh) object.dispose();
        else if (object instanceof Mesh || object instanceof LineSegments) object.geometry.dispose();
    });
    group.removeFromParent();
}

export function createMapScene(surface: HTMLDivElement, canvas: HTMLCanvasElement, initial: SceneProps, onLabels: (labels: Labels) => void) {
    const context = canvas.getContext('webgl2', { antialias: true, alpha: false });
    if (!context) throw new Error('WebGL 2 is unavailable');
    const renderer = new WebGLRenderer({ canvas, context });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    const scene = new Scene();
    scene.background = new Color(GRASS);
    scene.add(new HemisphereLight(0xfff7dc, 0x929d80, 1.7));
    const sun = new DirectionalLight(0xffead9, 2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -100, right: 100, bottom: -100, top: 100, near: 1, far: 400 });
    sun.shadow.bias = -0.00015;
    sun.shadow.normalBias = 0.035;
    sun.shadow.camera.updateProjectionMatrix();
    scene.add(sun, sun.target);

    const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 800);
    camera.position.set(initial.camera.x * TILE_SIZE, 84.7, -initial.camera.y * TILE_SIZE + 123.8);
    const controls = new OrbitControls(camera, surface);
    controls.target.set(initial.camera.x * TILE_SIZE, 0, -initial.camera.y * TILE_SIZE);
    controls.mouseButtons = { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE };
    controls.touches = { ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_ROTATE };
    controls.screenSpacePanning = false;
    controls.minPolarAngle = 0.12;
    controls.maxPolarAngle = Math.PI / 2 - 0.50;
    controls.minZoom = MIN_ZOOM / MAX_ZOOM;
    controls.maxZoom = 1;
    controls.rotateSpeed = 0.55;

    const projection = createProjection(camera);
    const materials = createTerrainMaterials();
    const models = createModels();
    const tileCache = new Map<number, MapTile>();
    const rendered = new Map<string, { group: Group; ground: Mesh; source: string }>();
    let props = initial;
    let applied = initial.camera;
    let viewport: Viewport = { width: 0, height: 0 };
    let blockData: ReadonlyMap<string, MapBlock> | undefined;
    let lastKeys = '';
    let lastState: number | undefined;
    let frame = 0;
    let disposed = false;
    let suppressCameraNotice = false;
    let cameraChanged = false;
    let pointer: { id: number; x: number; y: number; moved: boolean; city?: string } | null = null;

    function tileAt(x: number, y: number) {
        if (x < MAP_MIN || x > MAP_MAX || y < MAP_MIN || y > MAP_MAX) return undefined;
        return tileCache.get(tileIndex(x, y));
    }

    function schedule() {
        if (!disposed && !frame) frame = requestAnimationFrame(render);
    }

    function position(): Camera {
        return { x: controls.target.x / TILE_SIZE, y: -controls.target.z / TILE_SIZE, zoom: camera.zoom * MAX_ZOOM };
    }

    function controlsChanged() {
        if (!suppressCameraNotice) cameraChanged = true;
        schedule();
    }

    function applyView(next: Camera) {
        const previous = position();
        const dx = (next.x - previous.x) * TILE_SIZE;
        const dz = (previous.y - next.y) * TILE_SIZE;
        controls.target.x += dx;
        controls.target.z += dz;
        camera.position.x += dx;
        camera.position.z += dz;
        camera.zoom = next.zoom / MAX_ZOOM;
        camera.updateProjectionMatrix();
        suppressCameraNotice = true;
        controls.update();
        suppressCameraNotice = false;
        cameraChanged = false;
        applied = next;
    }

    function clampCamera() {
        const x = Math.max(MAP_MIN * TILE_SIZE, Math.min((MAP_MAX + 1) * TILE_SIZE, controls.target.x));
        const z = Math.max(-(MAP_MAX + 1) * TILE_SIZE, Math.min(-MAP_MIN * TILE_SIZE, controls.target.z));
        camera.position.x += x - controls.target.x;
        camera.position.z += z - controls.target.z;
        controls.target.x = x;
        controls.target.z = z;
    }

    function reconcile(keys: string[]) {
        const wanted = new Set(keys);
        for (const [key, block] of rendered) {
            if (wanted.has(key)) continue;
            disposeBlock(block.group);
            rendered.delete(key);
            renderer.shadowMap.needsUpdate = true;
        }
        for (const key of keys) {
            const block = props.blocks.get(key);
            if (!block) continue;
            const source = `${props.ownState}:${terrainSource(props.blocks, block)}`;
            const old = rendered.get(key);
            if (old?.source === source) continue;
            if (old) disposeBlock(old.group);
            const { group, ground } = buildTerrain(block, tileAt, props.ownState, materials);
            rendered.set(key, { group, ground, source });
            scene.add(group);
            renderer.shadowMap.needsUpdate = true;
            const current = () => !disposed && rendered.get(key)?.group === group;
            void models.add(group, block.tiles, props.ownState, current).then(() => {
                if (!current()) return;
                renderer.shadowMap.needsUpdate = true;
                schedule();
            }, () => {
                if (current()) props.onFailure();
            });
        }
    }

    function updateLabels(keys: string[]) {
        const cities: Labels['cities'] = [];
        const states = new Map<number, Labels['states'][number] & { distance: number }>();
        for (const key of keys) {
            const block = props.blocks.get(key);
            if (!block) continue;
            for (const tile of block.tiles) {
                const state = block.states[tile.stat];
                if (!tile.city && !state) continue;
                const { x, z } = tileCenter(tile.x, tile.y);
                const { left, top } = projection.screen(x, tile.city ? 1.65 : 0, z, viewport);
                if (left < 0 || left > viewport.width || top < 0 || top > viewport.height) continue;
                if (tile.city) {
                    cities.push({ x: tile.x, y: tile.y, city: tile.city, left, top });
                } else if (state && left >= 40 && left <= viewport.width - 40 && top >= 15 && top <= viewport.height - 15) {
                    const distance = Math.hypot(left - viewport.width / 2, top - viewport.height / 2);
                    if (distance < (states.get(tile.stat)?.distance ?? Infinity)) {
                        states.set(tile.stat, { id: tile.stat, name: state, left, top, distance });
                    }
                }
            }
        }
        onLabels({ cities, states: [...states.values()] });
    }

    function render() {
        frame = 0;
        if (!viewport.width || !viewport.height || disposed) return;
        clampCamera();
        camera.updateMatrixWorld();
        const next = position();
        const moved = next.x !== applied.x || next.y !== applied.y || next.zoom !== applied.zoom;
        if (cameraChanged && moved) {
            applied = next;
            props.onCamera(next);
        }
        cameraChanged = false;
        if (sun.target.position.distanceToSquared(controls.target) > 0.01 || !lastKeys) {
            sun.target.position.copy(controls.target);
            sun.position.copy(controls.target).add(new Vector3(-85, 110, 75));
            renderer.shadowMap.needsUpdate = true;
        }

        const keys = projection.visibleBlocks().map(blockKey);
        const request = keys.join(',');
        const changedData = blockData !== props.blocks;
        if (changedData) {
            blockData = props.blocks;
            tileCache.clear();
            for (const block of blockData.values()) {
                for (const tile of block.tiles) tileCache.set(tileIndex(tile.x, tile.y), tile);
            }
        }
        if (request !== lastKeys || changedData || lastState !== props.ownState) reconcile(keys);
        if (request !== lastKeys) {
            lastKeys = request;
            props.onBlockRequest(request);
        }
        lastState = props.ownState;
        updateLabels(keys);
        try {
            renderer.render(scene, camera);
        } catch {
            props.onFailure();
        }
    }

    function update(next: SceneProps) {
        const viewChanged = next.camera !== props.camera;
        const dataChanged = next.blocks !== props.blocks || next.ownState !== props.ownState;
        props = next;
        const resized = viewport.width !== next.viewport.width || viewport.height !== next.viewport.height;
        if (resized) {
            viewport = next.viewport;
            const size = TILE_SIZE / MAX_ZOOM / 2;
            camera.left = -viewport.width * size;
            camera.right = viewport.width * size;
            camera.top = viewport.height * size;
            camera.bottom = -viewport.height * size;
            camera.updateProjectionMatrix();
            renderer.setSize(viewport.width, viewport.height, false);
        }
        if (viewChanged && next.camera !== applied) applyView(next.camera);
        if (resized || dataChanged || viewChanged) schedule();
    }

    function pointerDown(event: PointerEvent) {
        if (pointer) {
            pointer.moved = true;
        } else if (event.button === 0) {
            const label = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-map-city]') : null;
            pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, city: label?.dataset.mapCity };
        }
    }

    function pointerMove(event: PointerEvent) {
        if (pointer?.id !== event.pointerId || pointer.moved) return;
        if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) >= 5) pointer.moved = true;
    }

    function pointerUp(event: PointerEvent) {
        if (pointer?.id !== event.pointerId) return;
        const selected = pointer;
        pointer = null;
        if (selected.moved || event.type !== 'pointerup') return;
        if (selected.city) {
            const [x, y] = selected.city.split(':').map(Number);
            const city = tileAt(x, y)?.city;
            if (city) props.onCity(city);
            return;
        }
        const bounds = surface.getBoundingClientRect();
        const x = 2 * (event.clientX - bounds.left) / bounds.width - 1;
        const y = 1 - 2 * (event.clientY - bounds.top) / bounds.height;
        const ray = projection.ray(x, y);
        const ground = [...rendered.values()].map(({ ground: mesh }) => mesh);
        const hit = ray.intersectObjects(ground, false)[0];
        if (!hit) return;
        const city = tileAt(Math.floor(hit.point.x / TILE_SIZE), Math.floor(-hit.point.z / TILE_SIZE))?.city;
        if (city) props.onCity(city);
    }

    function contextLost() {
        props.onFailure();
    }

    controls.addEventListener('change', controlsChanged);
    surface.addEventListener('pointerdown', pointerDown, true);
    surface.addEventListener('pointermove', pointerMove, true);
    surface.addEventListener('pointerup', pointerUp, true);
    surface.addEventListener('pointercancel', pointerUp, true);
    surface.addEventListener('lostpointercapture', pointerUp, true);
    canvas.addEventListener('webglcontextlost', contextLost);
    applyView(initial.camera);
    update(initial);

    function dispose() {
        disposed = true;
        cancelAnimationFrame(frame);
        controls.removeEventListener('change', controlsChanged);
        controls.dispose();
        surface.removeEventListener('pointerdown', pointerDown, true);
        surface.removeEventListener('pointermove', pointerMove, true);
        surface.removeEventListener('pointerup', pointerUp, true);
        surface.removeEventListener('pointercancel', pointerUp, true);
        surface.removeEventListener('lostpointercapture', pointerUp, true);
        canvas.removeEventListener('webglcontextlost', contextLost);
        for (const { group } of rendered.values()) disposeBlock(group);
        models.dispose();
        Object.values(materials).forEach((material) => material.dispose());
        sun.shadow.dispose();
        renderer.dispose();
    }

    return { update, dispose };
}
