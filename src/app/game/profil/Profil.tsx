import type { mesto, users } from '@prisma/client';
import Link from 'next/link';
import { Tabulka } from '@/app/_components/ui/Tabulka';
import { LANG } from '@/lib/game/lang';
import { VYZKUM_IDS } from '@/lib/game/vzorce';
import { nazevVyzkumu } from '@/lib/vyzkumData';
import { ProfilForm } from './ProfilForm';
import styles from './profil.module.scss';

type VerejnyProfil = Pick<users, 'id' | 'jmeno' | 'pop' | 'mest' | 'poradi' | 'stat' | 'statjmeno' | 'profil'>;
type VlastniUdaje = Pick<users, 'penize' | 'banka' | 'v1' | 'v2' | 'v3' | 'v4' | 'v5'>;
type ProfiloveMesto = Pick<mesto, 'id' | 'jmeno' | 'x' | 'y' | 'populace'>;

export function Profil({ hrac, mesta, vlastni }: { hrac: VerejnyProfil; mesta: ProfiloveMesto[]; vlastni?: VlastniUdaje }) {
    return (
        <>
            <h2 className={styles.nadpis}>{LANG[33]} {hrac.jmeno}</h2>
            <dl className={styles.udaje}>
                <div><dt>{LANG[40]}</dt><dd>{hrac.poradi || '—'}</dd></div>
                <div><dt>{LANG[36]}</dt><dd>{hrac.pop}</dd></div>
                <div><dt>{LANG[37]}</dt><dd>{hrac.mest}</dd></div>
                <div>
                    <dt>{LANG[89]}</dt>
                    <dd>{hrac.stat > 0 ? <Link href={`/game/stat?id=${hrac.stat}`}>{hrac.statjmeno}</Link> : 'Bez státu'}</dd>
                </div>
                {vlastni && <>
                    <div><dt>Peníze</dt><dd>{vlastni.penize.toLocaleString('cs-CZ')}</dd></div>
                    <div><dt>Banka</dt><dd>{vlastni.banka.toLocaleString('cs-CZ')}</dd></div>
                </>}
            </dl>
            <h3>{LANG[35]}</h3>
            <p className={styles.popis}>{hrac.profil || 'Hráč zatím nemá popis.'}</p>
            {vlastni && <ProfilForm profil={hrac.profil} />}
            <h3>Města</h3>
            {mesta.length === 0 ? <p>Hráč nemá žádné město.</p> : (
                <Tabulka varianta="prehled">
                    <thead>
                        <tr>
                            <th scope="col">{LANG[38]}</th>
                            <th scope="col">{LANG[36]}</th>
                            <th scope="col">{LANG[39]}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {mesta.map((mesto) => {
                            const mapa = `/game/mapa?x=${mesto.x}&y=${mesto.y}`;
                            return (
                                <tr key={mesto.id}>
                                    <td><Link href={mapa}>{mesto.jmeno}</Link></td>
                                    <td>{mesto.populace}</td>
                                    <td>{mesto.x}/{mesto.y}</td>
                                </tr>
                            );
                        })}
                    </tbody>
                </Tabulka>
            )}
            {vlastni && (
                <>
                    <h3>Výzkumy</h3>
                    <dl className={styles.udaje}>
                        {VYZKUM_IDS.map((id) => (
                            <div key={id}><dt>{nazevVyzkumu(id)}</dt><dd>{vlastni[`v${id}`]}</dd></div>
                        ))}
                    </dl>
                </>
            )}
        </>
    );
}
