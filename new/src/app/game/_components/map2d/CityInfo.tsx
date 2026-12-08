'use client';

import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { sendAttackAction } from '@/app/actions/battle';
import { Okno } from '@/app/_components/ui/Okno';
import { Tlacitko } from '@/app/_components/ui/Tlacitko';
import { LANG, nazevJednotky } from '@/lib/game/lang';
import type { MapCityDetail } from '@/repositories/MestoRepository';
import styles from './map2d.module.scss';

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
    const [action, setAction] = useState<'units' | 'resources' | null>(null);
    const [message, setMessage] = useState('');
    const [pending, startTransition] = useTransition();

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

    function send(form: FormData) {
        const selected = Object.fromEntries(units.flatMap((_, index) => {
            const type = index + 1;
            const count = Number(form.get(String(type)));
            return count > 0 ? [[type, count]] : [];
        }));
        startTransition(async () => {
            try {
                const result = await sendAttackAction(sourceId, target.id, selected);
                setMessage(result.success ? 'Jednotky byly odeslány.' : result.error ?? 'Jednotky se nepodařilo odeslat.');
                if (result.success) {
                    setAction(null);
                    router.refresh();
                }
            } catch {
                setMessage('Jednotky se nepodařilo odeslat.');
            }
        });
    }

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
                                {!city.own && <Tlacitko onClick={() => { setMessage(''); setAction('units'); }}>Poslat jednotky</Tlacitko>}
                                <Tlacitko onClick={() => { setMessage(''); setAction('resources'); }}>{LANG[70]}</Tlacitko>
                            </div>
                        )}
                        {action === 'resources' && <p role="status">Přeprava surovin mezi městy zatím není dostupná.</p>}
                        {action === 'units' && (
                            <form action={send} className={styles.unitForm}>
                                {units.some((count) => count > 0) ? (
                                    <>
                                        {units.map((count, index) => count > 0 && (
                                            <label key={index}>
                                                {nazevJednotky(index + 1)} ({count})
                                                <input type="number" name={String(index + 1)} min={0} max={count} defaultValue={0} />
                                            </label>
                                        ))}
                                        <Tlacitko type="submit" disabled={pending}>Odeslat útok</Tlacitko>
                                    </>
                                ) : <p>V aktuálním městě nejsou žádné jednotky k odeslání.</p>}
                            </form>
                        )}
                        {message && <p role="status">{message}</p>}
                    </>
                ) : <p role="status">{failed ? 'Informace o městě se nepodařilo načíst.' : 'Načítám informace o městě…'}</p>}
            </Okno>
        </dialog>
    );
}
