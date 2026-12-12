import type { mesto, users } from '@prisma/client';
import Link from 'next/link';
import { startUnitResearchAction, trainUnitsAction } from '@/app/actions/army';
import { Odpocet } from '@/app/_components/ui/Odpocet';
import { jednotkaCas, jednotkaCena, jednotkaPozadavky, jednotkyMax, vycvikovaBudova,
  type VycvikovaBudova } from '@/lib/armyData';
import { LANG, nazevJednotky } from '@/lib/game/lang';
import { JEDNOTKA_IDS, pechotniSpotreba, type Suroviny } from '@/lib/game/vzorce';
import { konecVycviku, type VycvikovaFronta } from '@/services/armada';
import { CenaStavby } from './Stavby';
import { VycvikForm } from './VycvikForm';
import styles from './vycvik.module.scss';

export function FrontaJednotek({ fronta }: { fronta: VycvikovaFronta }) {
  if (!fronta.length) return <p>Fronta výcviku je prázdná.</p>;
  return (
    <ul className={styles.queue}>
      {fronta.map(a => (
        <li key={a.id}>
          <strong>{nazevJednotky(a.jednotka)}</strong>
          {a.typ === 4 ? ' · výzkum' : ` · zbývá ${a.surovina1 ?? 1} ks`}
          {' · '}<Odpocet key={a.cas} konec={a.cas} opakovatObnovu />
          {a.typ === 5 && konecVycviku(a) > a.cas && <> do dalšího kusu</>}
        </li>
      ))}
    </ul>
  );
}

export function PrehledVycviku({ mesto, user, budova, zasoby, fronta, populace }: {
  mesto: mesto; user: users; budova: VycvikovaBudova; zasoby: Suroviny; fronta: VycvikovaFronta; populace: number;
}) {
  const mestoId = mesto.id;
  return (
    <>
      <h2>Fronta výcviku</h2>
      <FrontaJednotek fronta={fronta.filter(a => a.budovaVycviku === budova)} />
      {budova === 10 && <p>Volní obyvatelé pro výcvik <strong>{populace}</strong></p>}
      <div className={styles.grid}>
        {JEDNOTKA_IDS.filter(id => vycvikovaBudova(id) === budova).map(id => {
          const nazev = nazevJednotky(id);
          const odemcena = mesto[`v${id}`] > 0;
          const cena = jednotkaCena(id, !odemcena);
          const cas = jednotkaCas(id, mesto[`b${budova}`], !odemcena);
          const chybi = jednotkaPozadavky(id, mesto, user);
          const veVyzkumu = fronta.some(a => a.typ === 4 && a.jednotka === id);
          const maximum = jednotkyMax(id, zasoby, populace);
          const spotreba = pechotniSpotreba(id);

          async function vyzkoumat() {
            'use server';
            return startUnitResearchAction(mestoId, id);
          }
          async function vycvicit(data: FormData) {
            'use server';
            return trainUnitsAction(mestoId, id, Number(data.get('pocet')));
          }

          return (
            <section key={id} className={styles.card}>
              <h3>{nazev}</h3>
              <p><Link href={`/game/faq?sekce=jednotky&id=${id}`}>{LANG[136]} – {nazev}</Link></p>
              <p>Doma <strong>{mesto[`j${id}`]}</strong></p>
              <CenaStavby cena={cena} />
              <p>{cas} s{odemcena ? '/ks' : ' výzkum'}{spotreba > 0 && odemcena && ` · spotřeba ${spotreba} jídla/h`}</p>
              {odemcena ? (
                <>
                  <p>Maximum {maximum} ks</p>
                  {maximum > 0 && <VycvikForm akce={vycvicit} label="Vycvičit" jednotka={nazev} maximum={maximum} />}
                </>
              ) : veVyzkumu ? <p>Výzkum ve frontě</p>
                  : chybi.length > 0 ? <p>Vyžaduje {chybi.join(', ')}</p>
                    : cena.some((c, i) => c > 0 && c > zasoby[i]) ? <p>Nedostatek surovin</p>
                      : <VycvikForm akce={vyzkoumat} label="Vyzkoumat" />}
            </section>
          );
        })}
      </div>
    </>
  );
}
