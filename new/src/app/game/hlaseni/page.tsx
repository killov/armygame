import { redirect } from 'next/navigation';
import { DatabaseService } from '@/db/DatabaseService';
import type { PoctyJednotek } from '@/lib/armyData';
import { LANG } from '@/lib/game/lang';
import { getSession } from '@/lib/session';
import { dohonStavRequestu } from '@/services/engine/request';
import { Pocty } from '../_components/PrehledPohybu';
import styles from '../_components/vycvik.module.scss';

const formatCas = new Intl.DateTimeFormat('cs-CZ', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Prague' });

export default async function HlaseniPage() {
    const session = await getSession();
    if (!session) redirect('/');
    await dohonStavRequestu();
    const db = new DatabaseService().client;
    const hlaseni = await db.bitevni_hlaseni.findMany({
        where: { OR: [{ utocnik: session.userId }, { obrance: session.userId }] },
        orderBy: [{ cas: 'desc' }, { akce: 'desc' }],
    });

    return (
        <>
            <h1>Bitevní hlášení</h1>
            {hlaseni.length === 0 && <p>Zatím nemáš žádné hlášení.</p>}
            <ul className={styles.queue}>
                {hlaseni.map(h => (
                    <li key={h.akce}>
                        <article>
                            <h2>{h.mesto_utocnika} → {h.mesto_obrance}</h2>
                            <p>{h.utocnik === session.userId ? 'Tvůj útok' : 'Obrana města'} · {formatCas.format(h.cas * 1000)}</p>
                            <p>
                                {h.vitez === 1 ? 'Vítězství útočníka' : h.vitez === 2 ? 'Vítězství obránce' : 'Remíza'}
                                {' · '}Kola {h.kola} · Štěstí {h.stesti} %
                            </p>
                            <h3>Ztráty útočníka</h3>
                            <Pocty jednotky={h.ztraty_utocnika as PoctyJednotek} />
                            <h3>Ztráty obránce</h3>
                            <Pocty jednotky={h.ztraty_obrance as PoctyJednotek} />
                            <h3>Kořist</h3>
                            <div className={styles.counts}>
                                {(h.korist as number[]).map((pocet, i) => <span key={i}>{LANG[121 + i]} <strong>{pocet}</strong></span>)}
                            </div>
                        </article>
                    </li>
                ))}
            </ul>
        </>
    );
}
