'use client';

import { useActionState, useState } from 'react';
import { Tlacitko } from '@/app/_components/ui/Tlacitko';
import { PROFIL_MAX_DELKA } from '@/lib/game/profil';
import { ulozitProfilAction } from './actions';
import styles from './profil.module.scss';

export function ProfilForm({ profil }: { profil: string }) {
    const [popis, setPopis] = useState(profil);
    const [vysledek, action, pending] = useActionState(ulozitProfilAction, null);

    return (
        <form action={action} className={styles.form}>
            <label>
                Upravit popis profilu
                <textarea
                    name="profil"
                    rows={4}
                    maxLength={PROFIL_MAX_DELKA}
                    value={popis}
                    onChange={(event) => setPopis(event.target.value)}
                />
            </label>
            <Tlacitko type="submit" disabled={pending}>Uložit profil</Tlacitko>
            {vysledek && <p role={vysledek.ok ? 'status' : 'alert'}>{vysledek.zprava}</p>}
        </form>
    );
}
