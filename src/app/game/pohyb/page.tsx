import { getAktualniMesto } from '@/lib/game/aktualniMesto';
import { dohonStavRequestu } from '@/services/engine/request';
import { PrehledPohybu } from '../_components/PrehledPohybu';

export default async function PohybPage() {
    await dohonStavRequestu();
    const { mesto } = await getAktualniMesto();
    return (
        <>
            <h1>Pohyb jednotek</h1>
            <PrehledPohybu mestoId={mesto.id} />
        </>
    );
}
