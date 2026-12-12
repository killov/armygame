import 'reflect-metadata';
import Link from 'next/link';
import { Tabulka } from '@/app/_components/ui/Tabulka';
import { DatabaseService } from '@/db/DatabaseService';
import { getAktualniMesto } from '@/lib/game/aktualniMesto';
import { LANG } from '@/lib/game/lang';
import { idStatuNeboPozvanky, pravaStatu } from '@/lib/game/stat';
import { dohonStavRequestu } from '@/services/engine/request';
import { nactiStat, odeslanePozvanky, prijatePozvanky } from '@/services/stat';
import { StatForm } from './StatForm';
import styles from './page.module.scss';

export default async function StatPage({ searchParams }: { searchParams: Promise<{ id?: string | string[] }> }) {
    await dohonStavRequestu();
    const [{ user }, { id }] = await Promise.all([getAktualniMesto(), searchParams]);
    const statId = id === undefined ? user.stat : idStatuNeboPozvanky(id);
    const prisma = new DatabaseService().client;
    const prava = pravaStatu(user, statId ?? 0);
    const vlastniPrehled = id === undefined || prava.opustit;
    const [stat, prijate, odeslane] = await Promise.all([
        statId ? nactiStat(prisma, statId) : null,
        vlastniPrehled ? prijatePozvanky(prisma, user.id) : [],
        prava.spravovatPozvanky ? odeslanePozvanky(prisma, user.stat) : [],
    ]);

    return (
        <>
            <h2 className={styles.heading}>{LANG[89]}{stat && ` ${stat.jmeno}`}</h2>
            {!vlastniPrehled && <p><Link href="/game/stat">Můj stát a pozvánky</Link></p>}
            {!stat && id !== undefined && <p>Stát nebyl nalezen.</p>}
            {!stat && id === undefined && user.stat !== 0 && <p>Stát už není dostupný.</p>}

            {stat && (
                <section>
                    <h3>{LANG[92]}</h3>
                    <dl className={styles.stats}>
                        <div><dt>{LANG[40]}</dt><dd>{stat.poradi || '—'}</dd></div>
                        <div><dt>{LANG[36]}</dt><dd>{stat.pop.toLocaleString('cs-CZ')}</dd></div>
                        <div><dt>{LANG[91]}</dt><dd>{stat.clenove.length}</dd></div>
                    </dl>
                    <h3>Členové</h3>
                    <div className={styles.table}>
                        <Tabulka varianta="dorucene">
                            <thead>
                                <tr><th scope="col">{LANG[32]}</th><th scope="col">Práva</th><th scope="col">{LANG[56]}</th><th scope="col">{LANG[36]}</th></tr>
                            </thead>
                            <tbody>
                                {stat.clenove.map((clen) => (
                                    <tr key={clen.id}>
                                        <td><Link href={`/game/profil/${clen.id}`}>{clen.jmeno}</Link></td>
                                        <td>{pravaStatu({ stat: stat.id, sp_all: clen.sp_all }, stat.id).spravovatPozvanky ? 'Správce' : 'Člen'}</td>
                                        <td>{clen.mest}</td>
                                        <td>{clen.pop.toLocaleString('cs-CZ')}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </Tabulka>
                    </div>
                </section>
            )}

            {stat && prava.spravovatPozvanky && (
                <section>
                    <h3>{LANG[95]}</h3>
                    <StatForm typ="pozvat" popisek={LANG[95]} pole="Jméno hráče" />
                    {odeslane.length > 0 && (
                        <>
                            <h3>{LANG[96]}</h3>
                            <ul className={styles.invitations}>
                                {odeslane.map((pozvanka) => (
                                    <li key={pozvanka.id}>
                                        <span>{pozvanka.userjmeno}</span>
                                        <StatForm typ="zrusit" popisek="Zrušit pozvánku" pozvanka={pozvanka.id} />
                                    </li>
                                ))}
                            </ul>
                        </>
                    )}
                </section>
            )}

            {vlastniPrehled && (
                <section>
                    <h3>{LANG[102]}</h3>
                    {prijate.length === 0 ? <p>Nemáš žádné pozvánky.</p> : (
                        <ul className={styles.invitations}>
                            {prijate.map((pozvanka) => (
                                <li key={pozvanka.id}>
                                    <Link href={`/game/stat?id=${pozvanka.stat}`}>{pozvanka.jmeno}</Link>
                                    {prava.prijmout && <StatForm typ="prijmout" popisek={LANG[103]} pozvanka={pozvanka.id} />}
                                    <StatForm typ="odmitnout" popisek="Odmítnout" pozvanka={pozvanka.id} />
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            )}

            {vlastniPrehled && prava.zalozit && (
                <section>
                    <h3>{LANG[90]}</h3>
                    <StatForm typ="zalozit" popisek={LANG[90]} pole="Název státu" />
                </section>
            )}
            {prava.opustit && <StatForm typ="opustit" popisek={LANG[104]} />}
        </>
    );
}
