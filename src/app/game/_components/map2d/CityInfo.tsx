'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Okno } from '@/app/_components/ui/Okno';
import { Tlacitko } from '@/app/_components/ui/Tlacitko';
import { LANG } from '@/lib/game/lang';
import type { MapCityDetail } from '@/repositories/MestoRepository';
import styles from './map2d.module.scss';
import { SendUnitsForm } from './SendUnitsForm';

export interface SelectedCity {
    id: number;
    name: string;
}

export function CityInfo({ target, sourceId, units, onClose }: {
    target: SelectedCity;
    sourceId: number;
    units: number[];
    onClose: () => void;
}) {
    const dialog = useRef<HTMLDialogElement>(null);
    const title = useId();
    const router = useRouter();
    const [city, setCity] = useState<MapCityDetail | null>(null);
    const [failed, setFailed] = useState(false);
    const [action, setAction] = useState<'units' | null>(null);
    const [message, setMessage] = useState('');

    useEffect(() => {
        const element = dialog.current;
        if (!element) return;
        element.showModal();
        return () => element.close();
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        async function load() {
            try {
                const response = await fetch(`/api/mapa/mesta/${target.id}`, { signal: controller.signal });
                if (!response.ok) throw new Error('Město není dostupné.');
                const detail: MapCityDetail = await response.json();
                if (!controller.signal.aborted) setCity(detail);
            } catch {
                if (!controller.signal.aborted) setFailed(true);
            }
        }
        void load();
        return () => controller.abort();
    }, [target.id]);

    return (
        <dialog
            ref={dialog}
            className={styles.dialog}
            aria-labelledby={title}
            onCancel={(event) => {
                event.preventDefault();
                onClose();
            }}
            onPointerDown={(event) => {
                if (event.button === 0 && event.target === event.currentTarget) onClose();
            }}
        >
            <Okno className={styles.cityInfo}>
                <h2 id={title}>{city?.name ?? target.name}</h2>
                <button type="button" className={styles.close} aria-label="Zavřít informace o městě" onClick={onClose}>×</button>
                {city ? (
                    <>
                        <dl>
                            <dt>{LANG[39]}</dt><dd>[{city.x}|{city.y}]</dd>
                            <dt>{LANG[32]}</dt><dd>{city.player}</dd>
                            <dt>{LANG[36]}</dt><dd>{city.population}</dd>
                            <dt>{LANG[89]}</dt><dd>{city.state || '—'}</dd>
                        </dl>
                        {city.id === sourceId ? (
                            <Tlacitko onClick={() => { onClose(); router.push('/game/mesto'); }}>Přejít do města</Tlacitko>
                        ) : (
                            <div className={styles.actions}>
                                <Tlacitko onClick={() => { setMessage(''); setAction('units'); }}>Poslat jednotky</Tlacitko>
                                <Tlacitko onClick={() => { onClose(); router.push(`/game/budovy/9?cil=${city.id}`); }}>{LANG[70]}</Tlacitko>
                            </div>
                        )}
                        {action === 'units' && (
                            <SendUnitsForm key={sourceId} sourceId={sourceId} targetId={target.id} units={units} canAttack={!city.own} onSent={(attack) => {
                                setAction(null);
                                setMessage(attack ? 'Jednotky byly odeslány.' : 'Podpora byla odeslána.');
                                router.refresh();
                            }} />
                        )}
                        {message && <p role="status">{message}</p>}
                    </>
                ) : <p role="status">{failed ? 'Informace o městě se nepodařilo načíst.' : 'Načítám informace o městě…'}</p>}
            </Okno>
        </dialog>
    );
}
