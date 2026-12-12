import { Odpocet } from '@/app/_components/ui/Odpocet';
import { TYP_POHYBU, type PoctyJednotek } from '@/lib/armyData';
import { LANG, nazevJednotky } from '@/lib/game/lang';
import { JEDNOTKA_IDS } from '@/lib/game/vzorce';
import { DatabaseService } from '@/db/DatabaseService';
import { StahnoutPodporu } from './StahnoutPodporu';
import styles from './vycvik.module.scss';

export function Pocty({ jednotky }: { jednotky: PoctyJednotek }) {
    const typy = JEDNOTKA_IDS.filter(id => jednotky[`j${id}`] > 0);
    if (!typy.length) return <p>Žádné jednotky.</p>;
    return (
        <div className={styles.counts}>
            {typy.map(id => <span key={id}>{nazevJednotky(id)} <strong>{jednotky[`j${id}`]}</strong></span>)}
        </div>
    );
}

function Naklad({ obsah }: { obsah: (number | null)[] }) {
    const polozky = obsah.flatMap((pocet, i) => pocet ? [`${LANG[121 + i]} ${pocet}`] : []);
    return polozky.length > 0 ? <div>Náklad {polozky.join(' · ')}</div> : null;
}

export async function PrehledPohybu({ mestoId }: { mestoId: number }) {
    const db = new DatabaseService().client;
    const [cesty, podpory] = await db.$transaction([
        db.akce.findMany({
            where: { typ: 6, OR: [{ mesto: mestoId }, { cil: mestoId }, { odkud: mestoId }] },
            orderBy: [{ dokonceni: 'asc' }, { cas: 'asc' }, { id: 'asc' }],
        }),
        db.podpory.findMany({
            where: { OR: [{ mesto: mestoId }, { kde: mestoId }] },
            orderBy: { id: 'asc' },
        }),
    ]);
    const mestaIds = [...new Set([
        ...cesty.flatMap(a => [a.odkud ?? a.mesto, a.cil]),
        ...podpory.flatMap(p => [p.mesto, p.kde]),
    ])].filter(i => i !== null);
    const mesta = await db.mesto.findMany({ where: { id: { in: mestaIds } }, select: { id: true, jmeno: true } });
    const nazvy = new Map(mesta.map(m => [m.id, m.jmeno]));
    const nazev = (i: number | null) => i === null ? 'Neznámé město' : nazvy.get(i) ?? `Město ${i}`;

    return (
        <>
            <section>
                <h2>Na cestě</h2>
                {[
                    { titul: 'Odchozí', cesty: cesty.filter(a => (a.odkud ?? a.mesto) === mestoId) },
                    { titul: 'Příchozí', cesty: cesty.filter(a => a.cil === mestoId && (a.odkud ?? a.mesto) !== mestoId) },
                ].map(skupina => (
                    <div key={skupina.titul}>
                        <h3>{skupina.titul}</h3>
                        {!skupina.cesty.length ? <p>Žádné jednotky na cestě.</p> : (
                            <ul className={styles.queue}>
                                {skupina.cesty.map(a => {
                                    const prichod = a.dokonceni || a.cas;
                                    const typ = a.typ_jednotky === TYP_POHYBU.Utok ? 'Útok'
                                        : a.typ_jednotky === TYP_POHYBU.NavratUtoku ? 'Návrat z útoku'
                                        : a.mesto === a.cil && a.odkud !== null && a.odkud !== a.mesto ? 'Návrat podpory' : 'Podpora';
                                    return (
                                        <li key={a.id}>
                                            <strong>{typ}</strong> · {nazev(a.odkud ?? a.mesto)} → {nazev(a.cil)}
                                            {prichod !== null && <> · <Odpocet konec={prichod} opakovatObnovu /></>}
                                            <Pocty jednotky={a} />
                                            <Naklad obsah={[a.surovina1, a.surovina2, a.surovina3, a.surovina4]} />
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </div>
                ))}
            </section>
            <section>
                <h2>Podpory</h2>
                {[
                    { titul: 'Vlastní podpory jinde', podpory: podpory.filter(p => p.mesto === mestoId && p.kde !== mestoId), vlastni: true },
                    { titul: 'Podpory doma', podpory: podpory.filter(p => p.kde === mestoId), vlastni: false },
                ].map(skupina => (
                    <div key={skupina.titul}>
                        <h3>{skupina.titul}</h3>
                        {!skupina.podpory.length ? <p>Žádné podpory.</p> : (
                            <ul className={styles.queue}>
                                {skupina.podpory.map(p => (
                                    <li key={p.id}>
                                        <strong>{skupina.vlastni ? nazev(p.kde) : nazev(p.mesto)}</strong>
                                        <Pocty jednotky={p} />
                                        <Naklad obsah={[p.surovina1, p.surovina2, p.surovina3, p.surovina4]} />
                                        {skupina.vlastni && <StahnoutPodporu mestoId={mestoId} podporaId={p.id} />}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                ))}
            </section>
        </>
    );
}
