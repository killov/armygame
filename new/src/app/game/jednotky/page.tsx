import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Odpocet } from '@/app/_components/ui/Odpocet';
import { DatabaseService } from '@/db/DatabaseService';
import type { PoctyJednotek } from '@/lib/armyData';
import { getAktualniMesto } from '@/lib/game/aktualniMesto';
import { nazevBudovy, nazevJednotky } from '@/lib/game/lang';
import { JEDNOTKA_IDS } from '@/lib/game/vzorce';
import { vycvikovaFronta } from '@/services/armada';
import { dohonStavRequestu } from '@/services/engine/request';
import { FrontaJednotek } from '../_components/PrehledVycviku';
import styles from '../_components/vycvik.module.scss';

function Pocty({ jednotky }: { jednotky: PoctyJednotek }) {
  const typy = JEDNOTKA_IDS.filter(id => jednotky[`j${id}`] > 0);
  if (!typy.length) return <p>Žádné jednotky.</p>;
  return (
    <div className={styles.counts}>
      {typy.map(id => <span key={id}>{nazevJednotky(id)} <strong>{jednotky[`j${id}`]}</strong></span>)}
    </div>
  );
}

export default async function JednotkyPage() {
  await dohonStavRequestu();
  const { mesto: { id }, user } = await getAktualniMesto();
  const db = new DatabaseService().client;
  const [mesto, cesty, podpory, fronta] = await db.$transaction(async tx => Promise.all([
    tx.mesto.findFirst({ where: { id, user: user.id } }),
    tx.akce.findMany({ where: { typ: 6, OR: [{ mesto: id }, { cil: id }] }, orderBy: { cas: 'asc' } }),
    tx.podpory.findMany({ where: { OR: [{ mesto: id }, { kde: id }] }, orderBy: { id: 'asc' } }),
    vycvikovaFronta(tx, id),
  ]));
  if (!mesto) redirect('/game');

  const mestaIds = [...new Set([
    ...cesty.map(a => a.mesto === id ? a.cil : a.mesto),
    ...podpory.map(p => p.mesto === id ? p.kde : p.mesto),
  ])].filter(i => i !== null);
  const mesta = await db.mesto.findMany({ where: { id: { in: mestaIds } }, select: { id: true, jmeno: true } });
  const nazvy = new Map(mesta.map(m => [m.id, m.jmeno]));
  const nazevMesta = (i: number | null) => i === null ? 'Neznámé město' : nazvy.get(i) ?? `Město ${i}`;

  return (
    <>
      <h1>Jednotky</h1>
      <p><Link href="/game/budovy/10">{nazevBudovy(10)}</Link>{' · '}<Link href="/game/budovy/11">{nazevBudovy(11)}</Link></p>
      <section>
        <h2>Doma</h2>
        <Pocty jednotky={mesto} />
      </section>
      <section>
        <h2>Na cestě</h2>
        {!cesty.length ? <p>Žádné jednotky na cestě.</p> : (
          <ul className={styles.queue}>
            {cesty.map(a => (
              <li key={a.id}>
                {a.mesto === id ? `Odchozí do města ${nazevMesta(a.cil)}` : `Příchozí z města ${nazevMesta(a.mesto)}`}
                {a.cas !== null && <> · <Odpocet konec={a.cas} /></>}
                <Pocty jednotky={a} />
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h2>V podpoře</h2>
        {!podpory.length ? <p>Žádné jednotky v podpoře.</p> : (
          <ul className={styles.queue}>
            {podpory.map(p => (
              <li key={p.id}>
                {p.mesto === id ? `Vlastní ve městě ${nazevMesta(p.kde)}` : `Přijatá z města ${nazevMesta(p.mesto)}`}
                <Pocty jednotky={p} />
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h2>Fronta výcviku</h2>
        <FrontaJednotek fronta={fronta} />
      </section>
    </>
  );
}
