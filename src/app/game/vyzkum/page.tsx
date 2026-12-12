import { getAktualniMesto } from '@/lib/game/aktualniMesto';
import { dohonStavRequestu } from '@/services/engine/request';
import { PrehledVyzkumu } from '../_components/PrehledVyzkumu';

export default async function VyzkumPage() {
  await dohonStavRequestu();
  const { mesto } = await getAktualniMesto();
  return (
    <>
      <h1>Výzkum</h1>
      <PrehledVyzkumu mesto={mesto} />
    </>
  );
}
