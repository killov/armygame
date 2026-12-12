import 'reflect-metadata';
import { redirect } from 'next/navigation';
import { DatabaseService } from '@/db/DatabaseService';
import { getAktualniMesto } from '@/lib/game/aktualniMesto';
import { CityService } from '@/services/CityService';
import { dohonStavRequestu } from '@/services/engine/request';
import { FrontaStaveb, PrehledStaveb } from '../_components/Stavby';
import styles from './page.module.scss';

export default async function BudovyPage() {
  await dohonStavRequestu();
  const { mesto, user } = await getAktualniMesto();
  const prehled = await new CityService(new DatabaseService()).getBuildingOverview(user.id, mesto.id);
  if (!prehled) redirect('/game');

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>Budovy</h1>
      <h2>Fronta staveb</h2>
      <FrontaStaveb fronta={prehled.fronta} />
      <h2>Stavby ve městě</h2>
      <PrehledStaveb nabidky={prehled.nabidky} mestoId={mesto.id} now={prehled.now} />
    </div>
  );
}
