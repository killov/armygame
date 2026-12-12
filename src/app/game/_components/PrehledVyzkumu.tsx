import type { mesto } from '@prisma/client';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { startResearchAction } from '@/app/actions/research';
import { Odpocet } from '@/app/_components/ui/Odpocet';
import { DatabaseService } from '@/db/DatabaseService';
import { VYZKUM_IDS, penize } from '@/lib/game/vzorce';
import { jeVyzkumId, nazevVyzkumu, vyzkumCas, vyzkumCena, vyzkumPozadavky } from '@/lib/vyzkumData';
import { HODNOTY } from '@/lib/game/data';
import { LANG } from '@/lib/game/lang';
import { VycvikForm } from './VycvikForm';
import styles from './vycvik.module.scss';

export async function PrehledVyzkumu({ mesto }: { mesto: mesto }) {
  const db = new DatabaseService().client;
  const [user, aktivni] = await db.$transaction([
    db.users.findUnique({ where: { id: mesto.user } }),
    db.akce.findFirst({ where: { user: mesto.user, typ: 2 }, orderBy: { cas: 'asc' } }),
  ]);
  if (!user) redirect('/');
  const zustatek = penize(user.penize, user.banka);
  const mestoId = mesto.id;

  return (
    <>
      <p>Peníze <strong>{zustatek.toLocaleString('cs-CZ')}</strong></p>
      {mesto.b7 === 0 && <p><Link href="/game/budovy/7">Postavit výzkumné centrum</Link></p>}
      {aktivni && (
        <p>
          Probíhá výzkum{jeVyzkumId(aktivni.budova) && <> · {nazevVyzkumu(aktivni.budova)}</>}
          {aktivni.cas !== null && <> · <Odpocet key={aktivni.id} konec={aktivni.cas} opakovatObnovu /></>}
        </p>
      )}
      <div className={styles.grid}>
        {VYZKUM_IDS.map(id => {
          const nazev = nazevVyzkumu(id);
          const maximum = HODNOTY.vyzkum[id].maximum;
          const level = user[`v${id}`];
          const cena = vyzkumCena(id, level);
          const chybi = vyzkumPozadavky(id, mesto, user);
          async function spust() {
            'use server';
            return startResearchAction(mestoId, id);
          }
          return (
            <section key={id} className={styles.card}>
              <h3>{nazev}</h3>
              <p><Link href={`/game/faq?sekce=vyzkum&id=${id}`}>{LANG[136]} – {nazev}</Link></p>
              <p>Úroveň {level} / {maximum}</p>
              {level < maximum && (
                <>
                  <p>{cena} peněz · {vyzkumCas(id, level, mesto.b7)} s</p>
                  {chybi.length > 0 ? <p>Vyžaduje {chybi.join(', ')}</p>
                    : zustatek < cena ? <p>Nedostatek peněz</p>
                      : !aktivni && <VycvikForm akce={spust} label={`Zkoumat ${nazev}`} />}
                </>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
