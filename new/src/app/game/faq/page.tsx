import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getAktualniMesto } from '@/lib/game/aktualniMesto';
import { LANG, nazevBudovy, nazevJednotky } from '@/lib/game/lang';
import { nazevVyzkumu } from '@/lib/vyzkumData';
import { BUDOVA_IDS, JEDNOTKA_IDS, VYZKUM_IDS } from '@/lib/game/vzorce';
import type { AktualniMesto } from '@/services/MestoRamService';
import { TabulkaBudovy, TabulkaJednotky, TabulkaVyzkumu } from './TabulkyFaq';
import styles from './faq.module.scss';

const SEKCE = {
    budovy: {
        nazev: 'Budovy',
        polozky: BUDOVA_IDS.map((id) => ({
            id, nazev: nazevBudovy(id),
            detail: ({ mesto }: AktualniMesto) => <TabulkaBudovy id={id} mesto={mesto} />,
        })),
    },
    jednotky: {
        nazev: LANG[147],
        polozky: JEDNOTKA_IDS.map((id) => ({
            id, nazev: nazevJednotky(id),
            detail: ({ mesto }: AktualniMesto) => <TabulkaJednotky id={id} mesto={mesto} />,
        })),
    },
    vyzkum: {
        nazev: 'Výzkum',
        polozky: VYZKUM_IDS.map((id) => ({
            id, nazev: nazevVyzkumu(id),
            detail: ({ mesto, user }: AktualniMesto) => <TabulkaVyzkumu id={id} mesto={mesto} user={user} />,
        })),
    },
} as const;

type Sekce = keyof typeof SEKCE;

function jeSekce(value: unknown): value is Sekce {
    return typeof value === 'string' && Object.hasOwn(SEKCE, value);
}

export default async function FaqPage({ searchParams }: {
    searchParams: Promise<{ sekce?: string | string[]; id?: string | string[] }>;
}) {
    const { sekce, id } = await searchParams;
    if (sekce !== undefined && !jeSekce(sekce)) notFound();
    const kategorie = sekce ? SEKCE[sekce] : null;
    const polozka = kategorie?.polozky.find((polozka) => String(polozka.id) === id);
    if (id !== undefined && polozka === undefined) notFound();

    return (
        <>
            <h2>{LANG[136]}</h2>
            <nav aria-label="Kategorie nápovědy">
                <ul className={styles.kategorie}>
                    {Object.entries(SEKCE).map(([klic, { nazev }]) => (
                        <li key={klic}>
                            <Link href={`/game/faq?sekce=${klic}`} aria-current={sekce === klic ? 'location' : undefined}>
                                {nazev}
                            </Link>
                        </li>
                    ))}
                </ul>
            </nav>
            {kategorie && polozka === undefined && (
                <ul>
                    {kategorie.polozky.map(({ id, nazev }) => (
                        <li key={id}><Link href={`/game/faq?sekce=${sekce}&id=${id}`}>{nazev}</Link></li>
                    ))}
                </ul>
            )}
            {polozka?.detail(await getAktualniMesto())}
        </>
    );
}
