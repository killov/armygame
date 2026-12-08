'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { previewArmyMovementAction, sendArmyMovementAction } from '@/app/actions/army';
import { sendAttackAction } from '@/app/actions/battle';
import { Tlacitko } from '@/app/_components/ui/Tlacitko';
import { casVypravy, parametryVypravy, poctyJednotek } from '@/lib/armyData';
import { LANG, nazevJednotky } from '@/lib/game/lang';
import { cas } from '@/lib/game/suroviny';
import type { KrokTrasy, Souradnice } from '@/lib/game/trasa';
import { JEDNOTKA_IDS } from '@/lib/game/vzorce';
import styles from './map2d.module.scss';

function NahledTrasy({ start, kroky }: { start: Souradnice; kroky: KrokTrasy[] }) {
    const ref = useRef<HTMLCanvasElement>(null);
    useEffect(() => {
        const canvas = ref.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return;
        const points = [[start.x, start.y], ...kroky];
        let minX = start.x, maxX = start.x, minY = start.y, maxY = start.y;
        for (const [x, y] of points) {
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minY = Math.min(minY, y);
            maxY = Math.max(maxY, y);
        }
        const scale = Math.min((canvas.width - 24) / Math.max(1, maxX - minX), (canvas.height - 24) / Math.max(1, maxY - minY));
        const px = (x: number) => canvas.width / 2 + (x - (minX + maxX) / 2) * scale;
        const py = (y: number) => canvas.height / 2 + (y - (minY + maxY) / 2) * scale;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.beginPath();
        ctx.moveTo(px(start.x), py(start.y));
        for (const [x, y] of kroky) ctx.lineTo(px(x), py(y));
        ctx.strokeStyle = '#294b25';
        ctx.lineWidth = 3;
        ctx.stroke();
        const [x, y] = kroky.at(-1) ?? [start.x, start.y];
        for (const [xx, yy, color] of [[start.x, start.y, '#294b25'], [x, y, '#a53622']] as const) {
            ctx.beginPath();
            ctx.arc(px(xx), py(yy), 5, 0, 2 * Math.PI);
            ctx.fillStyle = color;
            ctx.fill();
        }
    }, [start, kroky]);

    return <canvas ref={ref} className={styles.route} width={330} height={95} role="img"
        aria-label={`Trasa z [${start.x}|${start.y}], počet kroků ${kroky.length}`} />;
}

export function SendUnitsForm({ sourceId, targetId, units, canAttack, onSent }: {
    sourceId: number;
    targetId: number;
    units: number[];
    canAttack: boolean;
    onSent: (attack: boolean) => void;
}) {
    const [preview, setPreview] = useState<Awaited<ReturnType<typeof previewArmyMovementAction>> | null>(null);
    const [selected, setSelected] = useState(JEDNOTKA_IDS.map(() => 0));
    const [cargo, setCargo] = useState<[number, number, number, number]>([0, 0, 0, 0]);
    const [error, setError] = useState('');
    const [attack, setAttack] = useState(false);
    const [pending, startTransition] = useTransition();
    const typySurovin = [0, 1, 2, 3] as const;
    const { nosnost, minutNaPole } = parametryVypravy(poctyJednotek(selected));
    const vaha = cargo.reduce((s, n) => s + n, 0);

    useEffect(() => {
        let cancelled = false;
        previewArmyMovementAction(sourceId, targetId).then(result => {
            if (!cancelled) setPreview(result);
        }).catch(() => {
            if (!cancelled) setPreview({ success: false, error: 'Trasu se nepodařilo načíst.' });
        });
        return () => { cancelled = true; };
    }, [sourceId, targetId]);

    function send() {
        setError('');
        startTransition(async () => {
            try {
                const result = attack
                    ? await sendAttackAction(sourceId, targetId, Object.fromEntries(
                        JEDNOTKA_IDS.filter(id => selected[id - 1] > 0).map(id => [id, selected[id - 1]]),
                    ))
                    : await sendArmyMovementAction(sourceId, targetId, 1, selected, cargo);
                if (result.success) onSent(attack);
                else setError(result.error ?? 'Jednotky se nepodařilo odeslat.');
            } catch {
                setError('Jednotky se nepodařilo odeslat.');
            }
        });
    }

    return (
        <form action={send} className={styles.unitForm}>
            <label>Typ výpravy
                <select name="typ" value={attack ? '0' : '1'} disabled={pending}
                    onChange={event => { setAttack(event.target.value === '0'); setError(''); }}>
                    <option value="1">Podpora</option>
                    {canAttack && <option value="0">Útok</option>}
                </select>
            </label>
            <fieldset disabled={pending}>
                <legend>Jednotky</legend>
                {JEDNOTKA_IDS.map((id, i) => (
                    <label key={id}>{nazevJednotky(id)} ({units[i] ?? 0})
                        <input type="number" min={0} max={units[i] ?? 0} value={selected[i]}
                            disabled={!units[i]} onChange={event => {
                                const value = Number(event.target.value);
                                setSelected(prev => prev.map((n, idx) => idx === i ? value : n));
                            }} />
                    </label>
                ))}
            </fieldset>
            {!attack && (
                <>
                    <fieldset disabled={pending || !preview?.success}>
                        <legend>Náklad</legend>
                        {typySurovin.map(i => (
                            <label key={i}>{LANG[121 + i]}
                                <input type="number" min={0} max={preview?.success ? preview.zasoby[i] : 0} value={cargo[i]}
                                    onChange={event => {
                                        const value = Number(event.target.value);
                                        setCargo(prev => {
                                            const next: [number, number, number, number] = [...prev];
                                            next[i] = value;
                                            return next;
                                        });
                                    }} />
                            </label>
                        ))}
                    </fieldset>
                    <p>Nosnost {vaha} / {nosnost}</p>
                    {vaha > nosnost && <p role="status">Náklad překračuje nosnost výpravy.</p>}
                    {preview?.success ? (
                        <>
                            <NahledTrasy start={preview.start} kroky={preview.trasa} />
                            <p>Délka trasy {(preview.trasa.at(-1)?.[2] ?? 0) / 10} · Doba cesty {minutNaPole
                                ? cas(casVypravy(preview.trasa.at(-1)?.[2] ?? 0, minutNaPole)) : '—'}</p>
                        </>
                    ) : <p role="status">{preview?.error ?? 'Načítám trasu…'}</p>}
                </>
            )}
            {error && <p role="status">{error}</p>}
            <Tlacitko type="submit" disabled={pending || !minutNaPole || (!attack && (!preview?.success || vaha > nosnost))}>
                {attack ? 'Odeslat útok' : 'Odeslat podporu'}
            </Tlacitko>
        </form>
    );
}
