import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CityInfo, type SelectedCity } from './map2d/CityInfo';
import { Map2D } from './map2d/Map2D';
import {
    blockRequestKey, centerCamera, MAX_ZOOM, MIN_ZOOM, visibleBlocks,
    zoomCamera, ZOOM_STEP, type Camera,
} from './map2d/geometry';
import { useMapBlocks } from './map2d/useMapBlocks';
import mapStyles from './map2d/map2d.module.scss';
import styles from './ram.module.scss';

const Map3D = dynamic(() => import('./map3d/Map3D').then(({ Map3D }) => Map3D), { ssr: false });
const MODE_KEY = 'armygame.mapMode';
type Mode = '2d' | '3d';

function storedMode(): Mode {
    try {
        return localStorage.getItem(MODE_KEY) === '2d' ? '2d' : '3d';
    } catch {
        return '3d';
    }
}

function subscribeToStorage(notify: () => void) {
    window.addEventListener('storage', notify);
    return () => window.removeEventListener('storage', notify);
}

function serverMode() {
    return null;
}

interface HomeCity {
    id: number;
    x: number;
    y: number;
}

/** Mount v herním rámu zachovává pozici i blokovou cache při navigaci mezi okny hry. */
export function MapaPozadi({ home, ownState, units, interactive, focus }: {
    home: HomeCity;
    ownState: number;
    units: number[];
    interactive: boolean;
    focus: Pick<HomeCity, 'x' | 'y'> | null;
}) {
    const surface = useRef<HTMLDivElement>(null);
    const [viewport, setViewport] = useState({ width: 0, height: 0 });
    const focusKey = focus ? `${focus.x}:${focus.y}` : null;
    const [view, setView] = useState(() => ({
        focusKey,
        homeId: home.id,
        camera: centerCamera(focus?.x ?? home.x, focus?.y ?? home.y),
    }));
    const [choice, setChoice] = useState<Mode | null>(null);
    const [webglFailed, setWebglFailed] = useState(false);
    const [atlasFailed, setAtlasFailed] = useState(false);
    const [target, setTarget] = useState<SelectedCity | null>(null);
    const [webglRequest, setWebglRequest] = useState('');
    // Odkaz vycentruje mapu při vstupu, po něm dál funguje posun i zoom.
    if (view.focusKey !== focusKey) {
        setView(focus
            ? { focusKey, homeId: home.id, camera: centerCamera(focus.x, focus.y) }
            : { ...view, focusKey });
        if (focus) setTarget(null);
    }
    const preference = useSyncExternalStore(subscribeToStorage, storedMode, serverMode);
    const camera = view.homeId === home.id ? view.camera : centerCamera(home.x, home.y);
    const mode: Mode | null = webglFailed ? '2d' : choice ?? preference;
    const request = mode === '2d' ? blockRequestKey(visibleBlocks(camera, viewport)) : webglRequest;
    const { blocks, failed } = useMapBlocks(request);

    useEffect(() => {
        const element = surface.current;
        if (!element) return;
        const observer = new ResizeObserver(([entry]) => {
            setViewport({ width: entry.contentRect.width, height: entry.contentRect.height });
        });
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    const setCamera = useCallback((next: Camera) => {
        setView(current => ({ ...current, homeId: home.id, camera: next }));
    }, [home.id]);
    const fallback = useCallback(() => setWebglFailed(true), []);
    const atlasFailure = useCallback(() => setAtlasFailed(true), []);

    function chooseMode(next: Mode) {
        setChoice(next);
        if (next === '2d') setAtlasFailed(false);
        else setWebglRequest('');
        try {
            localStorage.setItem(MODE_KEY, next);
        } catch {
            // Keep the new mode for the current page even without storage.
        }
    }

    function controlsZoom(zoom: number) {
        setCamera(zoomCamera(camera, zoom - camera.zoom, viewport.width / 2, viewport.height / 2, viewport));
    }

    const surfaceProps = { homeId: home.id, camera, viewport, blocks, ownState, onCamera: setCamera, onCity: setTarget };
    const sliderZoom = MIN_ZOOM + Math.round((camera.zoom - MIN_ZOOM) / ZOOM_STEP) * ZOOM_STEP;

    return (
        <div ref={surface} id="back" className={styles.back} data-testid="mapa-pozadi" data-mode={mode ?? undefined} inert={!interactive}>
            {mode === '2d' && <Map2D {...surfaceProps} onFailure={atlasFailure} />}
            {mode === '3d' && <Map3D {...surfaceProps} onFailure={fallback} onBlockRequest={setWebglRequest} />}
            {interactive && (
                <>
                    <div className={`${styles.mapControls} ${mapStyles.controls}`}>
                        <button type="button" aria-label="Oddálit mapu" disabled={camera.zoom <= MIN_ZOOM} onClick={() => controlsZoom(camera.zoom - ZOOM_STEP)}>−</button>
                        <input type="range" aria-label="Přiblížení mapy" min={MIN_ZOOM} max={MAX_ZOOM} step={ZOOM_STEP} value={sliderZoom} onChange={(event) => controlsZoom(Number(event.target.value))} />
                        <button type="button" aria-label="Přiblížit mapu" disabled={camera.zoom >= MAX_ZOOM} onClick={() => controlsZoom(camera.zoom + ZOOM_STEP)}>+</button>
                        <button type="button" onClick={() => setCamera({ ...centerCamera(home.x, home.y), zoom: camera.zoom })}>Moje město</button>
                        {mode && <button type="button" disabled={webglFailed} onClick={() => chooseMode(mode === '3d' ? '2d' : '3d')}>{mode === '3d' ? 'Přepnout na 2D' : 'Přepnout na 3D'}</button>}
                    </div>
                    {(failed || (mode === '2d' && atlasFailed)) && <p className={mapStyles.error} role="status">Mapu se nepodařilo načíst.</p>}
                    {webglFailed && !failed && !atlasFailed && <p className={mapStyles.error} role="status">3D mapa není dostupná. Zobrazuje se 2D mapa.</p>}
                    {target && <CityInfo key={target.id} target={target} sourceId={home.id} units={units} onClose={() => setTarget(null)} />}
                </>
            )}
        </div>
    );
}
