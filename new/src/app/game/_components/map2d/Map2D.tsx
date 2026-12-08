import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { blockKey, tileBlock, type MapTile } from '@/lib/game/mapBlocks';
import type { MapSurfaceProps } from '../mapSurface';
import { drawMap, type RasterCache } from './drawMap';
import {
    origin, panCamera, visibleBlocks,
    zoomCamera, ZOOM_STEP, type Camera,
} from './geometry';
import mapStyles from './map2d.module.scss';

interface Drag {
    pointer: number;
    x: number;
    y: number;
    camera: Camera;
    moved: boolean;
}

const ATLAS_URL = '/mapa/FULL_MAP_TIME3.png';

export function Map2D({ homeId, camera, viewport, blocks, ownState, onCamera, onCity, onFailure }: MapSurfaceProps) {
    const surface = useRef<HTMLDivElement>(null);
    const canvas = useRef<HTMLCanvasElement>(null);
    const drag = useRef<Drag | null>(null);
    const rasterCache = useRef<RasterCache>(new Map());
    const [dragging, setDragging] = useState(false);
    const [atlas, setAtlas] = useState<HTMLImageElement | null>(null);
    const visible = visibleBlocks(camera, viewport);
    const latestCamera = useRef(camera);

    useLayoutEffect(() => {
        latestCamera.current = camera;
    }, [camera]);

    useEffect(() => {
        const image = new Image();
        image.onload = () => setAtlas(image);
        image.onerror = onFailure;
        image.src = ATLAS_URL;
        return () => {
            image.onload = null;
            image.onerror = null;
        };
    }, [onFailure]);

    useEffect(() => {
        const element = surface.current;
        if (!element) return;
        const wheel = (event: WheelEvent) => {
            event.preventDefault();
            if (drag.current || event.deltaY === 0) return;
            const rect = element.getBoundingClientRect();
            const next = zoomCamera(latestCamera.current,
                event.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP,
                event.clientX - rect.left, event.clientY - rect.top, viewport);
            latestCamera.current = next;
            onCamera(next);
        };
        element.addEventListener('wheel', wheel, { passive: false });
        return () => element.removeEventListener('wheel', wheel);
    }, [onCamera, viewport]);

    useLayoutEffect(() => {
        if (canvas.current && atlas) {
            drawMap(canvas.current, atlas, camera, viewport, visible, blocks, ownState, rasterCache.current);
        }
    });

    const offset = origin(camera, viewport);
    const cities: MapTile[] = [];
    const stateLabels = new Map<number, { name: string; left: number; top: number; distance: number }>();
    for (const position of visible) {
        const block = blocks.get(blockKey(position));
        if (!block) continue;
        for (const tile of block.tiles) {
            const left = offset.x + (tile.x + 0.5) * camera.zoom;
            const top = offset.y - (tile.y + 0.5) * camera.zoom;
            const halfTile = camera.zoom / 2;
            if (left < -halfTile || top < -halfTile || left > viewport.width + halfTile || top > viewport.height + halfTile) continue;
            if (tile.city) {
                cities.push(tile);
                continue;
            }
            const name = block.states[tile.stat];
            if (!name || left < 40 || left > viewport.width - 40 || top < 15 || top > viewport.height - 15) continue;
            const distance = Math.hypot(left - viewport.width / 2, top - viewport.height / 2);
            if (distance < (stateLabels.get(tile.stat)?.distance ?? Infinity)) {
                stateLabels.set(tile.stat, { name, left, top, distance });
            }
        }
    }

    function pointerDown(event: PointerEvent<HTMLDivElement>) {
        if (event.button !== 0 || drag.current) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, camera, moved: false };
    }

    function pointerMove(event: PointerEvent<HTMLDivElement>) {
        const tracking = drag.current;
        if (tracking?.pointer !== event.pointerId) return;
        const dx = event.clientX - tracking.x;
        const dy = event.clientY - tracking.y;
        if (!tracking.moved && Math.hypot(dx, dy) < 5) return;
        tracking.moved = true;
        setDragging(true);
        onCamera(panCamera(tracking.camera, dx, dy));
    }

    function endDrag(event: PointerEvent<HTMLDivElement>, select: boolean) {
        const tracking = drag.current;
        if (tracking?.pointer !== event.pointerId) return;
        drag.current = null;
        setDragging(false);
        if (!select || tracking.moved) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        const x = Math.floor((event.clientX - bounds.left - offset.x) / camera.zoom);
        const y = Math.ceil((offset.y - event.clientY + bounds.top) / camera.zoom) - 1;
        const block = blocks.get(blockKey(tileBlock(x, y)));
        const city = block?.tiles.find((tile) => tile.x === x && tile.y === y)?.city;
        if (city) onCity(city);
    }

    return (
        <div
            ref={surface}
            className={`${mapStyles.surface} ${dragging ? mapStyles.dragging : ''}`}
            role="region"
            aria-label="Mapa světa"
            onPointerDown={pointerDown}
            onPointerMove={pointerMove}
            onPointerUp={(event) => endDrag(event, true)}
            onPointerCancel={(event) => endDrag(event, false)}
            onLostPointerCapture={(event) => endDrag(event, false)}
        >
            <canvas ref={canvas} className={mapStyles.canvas} aria-hidden="true" />
            {[...stateLabels.entries()].map(([id, state]) => (
                <span key={id} className={mapStyles.state} style={{ left: state.left, top: state.top }}>{state.name}</span>
            ))}
            {cities.map(({ city, x, y }) => city && (
                <button
                    key={city.id}
                    type="button"
                    className={`${mapStyles.marker} ${city.id === homeId ? mapStyles.ownMarker : ''}`}
                    style={{
                        left: offset.x + x * camera.zoom,
                        top: offset.y - (y + 1) * camera.zoom,
                        width: camera.zoom,
                        height: camera.zoom,
                    }}
                    title={`${city.name} [${x}|${y}]`}
                    aria-label={city.name}
                    onClick={(event) => {
                        if (event.detail === 0) onCity(city);
                    }}
                >
                    <span>{city.name}</span>
                </button>
            ))}
        </div>
    );
}
