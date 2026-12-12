'use server';

import 'reflect-metadata';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { DatabaseService } from '@/db/DatabaseService';
import { PROFIL_MAX_DELKA } from '@/lib/game/profil';
import { getSession } from '@/lib/session';

type Vysledek = { ok: boolean; zprava: string };

export async function ulozitProfilAction(_stav: Vysledek | null, formData: FormData): Promise<Vysledek> {
    const session = await getSession();
    if (!session) redirect('/');
    const profil = formData.get('profil');
    if (typeof profil !== 'string' || profil.length > PROFIL_MAX_DELKA) {
        return { ok: false, zprava: `Popis může mít nejvýše ${PROFIL_MAX_DELKA} znaků.` };
    }

    const { count } = await new DatabaseService().client.users.updateMany({
        where: { id: session.userId },
        data: { profil },
    });
    if (count === 0) redirect('/');
    revalidatePath('/game/profil');
    revalidatePath(`/game/profil/${session.userId}`);
    return { ok: true, zprava: 'Profil byl uložen.' };
}
