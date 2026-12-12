import Link from 'next/link';
import { DatabaseService } from '@/db/DatabaseService';
import { getAktualniMesto } from '@/lib/game/aktualniMesto';
import { nazevBudovy } from '@/lib/game/lang';
import { vycvikovaFronta } from '@/services/armada';
import { dohonStavRequestu } from '@/services/engine/request';
import { FrontaJednotek } from '../_components/PrehledVycviku';
import { Pocty, PrehledPohybu } from '../_components/PrehledPohybu';

export default async function JednotkyPage() {
  await dohonStavRequestu();
  const { mesto } = await getAktualniMesto();
  const fronta = await vycvikovaFronta(new DatabaseService().client, mesto.id);

  return (
    <>
      <h1>Jednotky</h1>
      <p><Link href="/game/budovy/10">{nazevBudovy(10)}</Link>{' · '}<Link href="/game/budovy/11">{nazevBudovy(11)}</Link></p>
      <section>
        <h2>Doma</h2>
        <Pocty jednotky={mesto} />
      </section>
      <PrehledPohybu mestoId={mesto.id} />
      <section>
        <h2>Fronta výcviku</h2>
        <FrontaJednotek fronta={fronta} />
      </section>
    </>
  );
}
