import 'reflect-metadata';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { DatabaseService } from '@/db/DatabaseService';
import { getAktualniMesto } from '@/lib/game/aktualniMesto';
import { MestoRepository } from '@/repositories/MestoRepository';
import { AkceRepository } from '@/repositories/AkceRepository';
import { BattleService } from '@/services/BattleService';
import { CityService } from '@/services/CityService';
import { dohonStavRequestu } from '@/services/engine/request';
import { FrontaStaveb, PrehledStaveb, SUROVINY } from '../_components/Stavby';
import styles from './page.module.scss';

export default async function MestoPage() {
  await dohonStavRequestu();
  const { mesto, user } = await getAktualniMesto();
  const db = new DatabaseService();
  const battle = new BattleService(new MestoRepository(db), new AkceRepository(db), db);
  await battle.processArrivals(mesto.id);
  const prehled = await new CityService(db).getBuildingOverview(user.id, mesto.id);
  if (!prehled) redirect('/game');
  const { mesto: m, zasoby, produkce, fronta, nabidky, now } = prehled;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.cityName}>{m.jmeno}</h1>
        <p className={styles.cityPos}>
          <Link href="/game/mapa">[{m.x}, {m.y}]</Link> · Populace {m.populace}
        </p>
        <p className={styles.cityPos}>
          Hráč <Link href="/game/profil">{user.jmeno}</Link> · {m.statjmeno || 'Bez státu'}
        </p>
      </header>

      <div className={styles.resourcesGrid}>
        {SUROVINY.map(({ nazev, ikona }, i) => (
          <div key={nazev} className={styles.resourceCard}>
            <span className={styles.resourceCardIcon} aria-hidden>{ikona}</span>
            <span className={styles.resourceCardName}>{nazev}</span>
            <span className={styles.resourceCardValue}>{zasoby[i].toLocaleString('cs-CZ')}</span>
            <span className={styles.resourceCardProd}>{produkce[i].toLocaleString('cs-CZ', { signDisplay: 'always' })}/h</span>
            <span className={styles.resourceCardCap}>Sklad {m.sklad.toLocaleString('cs-CZ')}</span>
          </div>
        ))}
      </div>

      <h2 className={styles.sectionTitle}>Fronta staveb</h2>
      <FrontaStaveb fronta={fronta} />
      <h2 className={styles.sectionTitle}>Budovy</h2>
      <PrehledStaveb nabidky={nabidky} mestoId={m.id} now={now} />
    </div>
  );
}
