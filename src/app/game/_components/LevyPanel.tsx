'use client';

import Link from 'next/link';
import { LANG, LANG_JEDNOTKY } from '@/lib/game/lang';
import styles from './ram.module.scss';

/** #levo: „Jednotky" (vlastní + podpory, Mesto::jednotky). */
export function LevyPanel({
    jednotky,
    otevreny,
}: {
    jednotky: readonly number[];
    otevreny: boolean;
}) {
    const radky = LANG_JEDNOTKY.map((nazev, i) => ({ nazev, pocet: jednotky[i] })).filter((j) => j.pocet > 0);

    return (
        <aside id="levo" className={`${styles.levo} ${otevreny ? styles.levoOtevrene : ''}`}>
            <div className={styles.jednotky} id="jed">
                <h2>
                    <Link href="/game/jednotky">{LANG[147]}</Link>
                </h2>
                <table id="jednotky">
                    <tbody>
                        {radky.length > 0 ? (
                            radky.map((j) => (
                                <tr key={j.nazev}>
                                    <td>{j.nazev}</td>
                                    <td>{j.pocet}</td>
                                </tr>
                            ))
                        ) : (
                            <tr>
                                <td>Žádné</td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
            <div className={styles.jednotky}>
                <h2><Link href="/game/mapa">Poslat jednotky</Link></h2>
                <h2><Link href="/game/pohyb">Pohyb jednotek</Link></h2>
                <h2><Link href="/game/hlaseni">Bitevní hlášení</Link></h2>
                <h2><Link href="/game/faq">{LANG[136]}</Link></h2>
            </div>
        </aside>
    );
}
