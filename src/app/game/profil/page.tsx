import { getAktualniMesto } from '@/lib/game/aktualniMesto';
import { Profil } from './Profil';

export default async function ProfilPage() {
    const { user, mesta } = await getAktualniMesto();
    return <Profil hrac={user} mesta={mesta} vlastni={user} />;
}
