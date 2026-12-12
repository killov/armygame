'use client';

import { useActionState } from 'react';
import { statAction } from '@/app/actions/stat';
import { Tlacitko } from '@/app/_components/ui/Tlacitko';
import type { AkceStatu } from '@/services/stat';
import styles from './page.module.scss';

type Props = { typ: AkceStatu['typ']; popisek: string; pole?: string; pozvanka?: number };

export function StatForm({ typ, popisek, pole, pozvanka }: Props) {
    const [chyba, action, pending] = useActionState(statAction.bind(null, typ), null);
    return (
        <form action={action} className={styles.form}>
            {pole && (
                <label className={styles.field}>
                    {pole}
                    <input type="text" name="jmeno" maxLength={20} required />
                </label>
            )}
            {pozvanka !== undefined && <input type="hidden" name="pozvanka" value={pozvanka} />}
            <Tlacitko type="submit" disabled={pending}>{popisek}</Tlacitko>
            {chyba && <p className={styles.error} role="alert">{chyba}</p>}
        </form>
    );
}
