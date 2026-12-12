'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import type { MapSurfaceProps } from '../mapSurface';
import styles from '../map2d/map2d.module.scss';
import { createMapScene, type Labels } from './scene';

interface Props extends MapSurfaceProps {
    onBlockRequest: (keys: string) => void;
}

export function Map3D(props: Props) {
    const surface = useRef<HTMLDivElement>(null);
    const canvas = useRef<HTMLCanvasElement>(null);
    const runtime = useRef<ReturnType<typeof createMapScene> | null>(null);
    const latest = useRef(props);
    const [labels, setLabels] = useState<Labels>({ cities: [], states: [] });

    useLayoutEffect(() => {
        latest.current = props;
        runtime.current?.update(props);
    });

    useLayoutEffect(() => {
        if (!surface.current || !canvas.current) return;
        try {
            const scene = createMapScene(surface.current, canvas.current, latest.current, setLabels);
            runtime.current = scene;
            return () => {
                scene.dispose();
                runtime.current = null;
            };
        } catch {
            latest.current.onFailure();
        }
    }, []);

    return (
        <div ref={surface} className={styles.surface} role="region" aria-label="Mapa světa">
            <canvas ref={canvas} className={styles.canvas} aria-hidden="true" />
            {labels.states.map(({ id, name, left, top }) => (
                <span key={id} className={styles.state} style={{ left, top }}>{name}</span>
            ))}
            {labels.cities.map(({ city, x, y, left, top }) => (
                <button
                    key={city.id}
                    type="button"
                    className={`${styles.marker} ${styles.webglMarker} ${city.id === props.homeId ? styles.ownMarker : ''}`}
                    style={{ left, top }}
                    data-map-city={`${x}:${y}`}
                    title={`${city.name} [${x}|${y}]`}
                    aria-label={city.name}
                    onClick={(event) => {
                        if (event.detail === 0) props.onCity(city);
                    }}
                >
                    <span>{city.name}</span>
                </button>
            ))}
        </div>
    );
}
