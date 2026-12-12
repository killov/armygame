import { Cena } from '@/app/_components/ui/Cena';
import { Tabulka } from '@/app/_components/ui/Tabulka';
import { jednotkaCas, jednotkaCena, vycvikovaBudova } from '@/lib/armyData';
import { HODNOTY, type BudovaId, type JednotkaId, type Pozadavky, type SurovinaId, type VyzkumId } from '@/lib/game/data';
import { LANG, nazevBudovy, nazevJednotky } from '@/lib/game/lang';
import { obchodnici } from '@/lib/game/obchod';
import { trvani } from '@/lib/game/suroviny';
import {
    banka, budovaCas, budovaCena, budovaSpotreba, produkce, sklad, stavbaUrychleni,
    VYZKUM_IDS, type UrovneBudov, type UrovneVyzkumu,
} from '@/lib/game/vzorce';
import { nazevVyzkumu, vyzkumCas, vyzkumCena } from '@/lib/vyzkumData';
import { CenaStavby } from '../_components/Stavby';
import styles from './faq.module.scss';

function PozadavkyPolozky({ budovy, vyzkum }: { budovy: Pozadavky; vyzkum: Pozadavky }) {
    const pozadavky = [
        ...Object.entries(budovy).map(([id, uroven]) => ({ nazev: nazevBudovy(Number(id)), uroven })),
        ...VYZKUM_IDS.flatMap((id) => vyzkum[id] ? [{ nazev: nazevVyzkumu(id), uroven: vyzkum[id] }] : []),
    ];
    return (
        <p>Požadavky: {pozadavky.length
            ? pozadavky.map(({ nazev, uroven }) => `${nazev} (${LANG[31]} ${uroven})`).join(', ')
            : 'žádné'}</p>
    );
}

function vlastnostBudovy(id: BudovaId, maximum: number) {
    switch (id) {
        case 1:
        case 7:
        case 10:
        case 11:
            return { nazev: 'Rychlost stavby', hodnota: (uroven: number) => `${Math.round(100 * stavbaUrychleni(uroven, maximum))}%` };
        case 2:
        case 3:
        case 4:
        case 5:
            return { nazev: LANG[120], hodnota: (uroven: number) => produkce((id - 1) as SurovinaId, uroven) };
        case 6:
            return { nazev: LANG[140], hodnota: sklad };
        case 8:
            return { nazev: LANG[140], hodnota: banka };
        case 9:
            return { nazev: 'Počet obchodníků', hodnota: obchodnici };
    }
}

export function TabulkaBudovy({ id, mesto }: { id: BudovaId; mesto: UrovneBudov }) {
    const data = HODNOTY.budovy[id];
    const vlastnost = vlastnostBudovy(id, data.maximum);
    return (
        <>
            <h3>{nazevBudovy(id)}</h3>
            <PozadavkyPolozky budovy={data.pozadavky} vyzkum={data.pozadavky_vyzkum} />
            <div className={styles.tabulka}>
                <Tabulka varianta="prehled">
                    <thead>
                        <tr>
                            <th scope="col">{LANG[31]}</th>
                            <th scope="col">Cena</th>
                            <th scope="col">{LANG[64]}</th>
                            <th scope="col">{LANG[114]}</th>
                            <th scope="col">{vlastnost.nazev}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {Array.from({ length: data.maximum }, (_, index) => {
                            const uroven = index + 1;
                            return (
                                <tr key={uroven} aria-current={uroven === mesto[`b${id}`] || undefined}>
                                    <td>{uroven}</td>
                                    <td><CenaStavby cena={budovaCena(id, uroven)} /></td>
                                    <td>{trvani(budovaCas(mesto.b1, id, uroven))}</td>
                                    <td>{budovaSpotreba(id, uroven)}</td>
                                    <td>{vlastnost.hodnota(uroven)}</td>
                                </tr>
                            );
                        })}
                    </tbody>
                </Tabulka>
            </div>
        </>
    );
}

export function TabulkaJednotky({ id, mesto }: { id: JednotkaId; mesto: UrovneBudov }) {
    const data = HODNOTY.jednotky[id];
    return (
        <>
            <h3>{nazevJednotky(id)}</h3>
            <PozadavkyPolozky budovy={data.vyzkum_pozadavky_budovy} vyzkum={data.vyzkum_pozadavky_vyzkum} />
            <div className={styles.tabulka}>
                <Tabulka varianta="prehled">
                    <thead>
                        <tr>
                            <th scope="col">Cena výcviku</th>
                            <th scope="col">Doba výcviku</th>
                            <th scope="col">{LANG[115]}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td><CenaStavby cena={jednotkaCena(id, false)} /></td>
                            <td>{trvani(jednotkaCas(id, mesto[`b${vycvikovaBudova(id)}`], false))}</td>
                            <td>{data.spotreba}</td>
                        </tr>
                    </tbody>
                </Tabulka>
            </div>
        </>
    );
}

export function TabulkaVyzkumu({ id, mesto, user }: { id: VyzkumId; mesto: UrovneBudov; user: UrovneVyzkumu }) {
    const data = HODNOTY.vyzkum[id];
    return (
        <>
            <h3>{nazevVyzkumu(id)}</h3>
            <PozadavkyPolozky budovy={data.pozadavky_budova} vyzkum={data.pozadavky} />
            <div className={styles.tabulka}>
                <Tabulka varianta="prehled">
                    <thead>
                        <tr>
                            <th scope="col">{LANG[31]}</th>
                            <th scope="col">Cena</th>
                            <th scope="col">{LANG[64]}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {Array.from({ length: data.maximum }, (_, index) => (
                            <tr key={index} aria-current={index + 1 === user[`v${id}`] || undefined}>
                                <td>{index + 1}</td>
                                <td><Cena druh="surovina0">{vyzkumCena(id, index)}</Cena></td>
                                <td>{trvani(vyzkumCas(id, index, mesto.b7))}</td>
                            </tr>
                        ))}
                    </tbody>
                </Tabulka>
            </div>
        </>
    );
}
