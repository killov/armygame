'use server';

import 'reflect-metadata';
import { revalidatePath } from 'next/cache';
import { DatabaseService } from '@/db/DatabaseService';
import { getAktualniMesto } from '@/lib/game/aktualniMesto';
import { LANG } from '@/lib/game/lang';
import { idStatuNeboPozvanky } from '@/lib/game/stat';
import { dohonStavRequestu } from '@/services/engine/request';
import { provedAkciStatu, type AkceStatu } from '@/services/stat';

export async function statAction(typ: AkceStatu['typ'], _stav: string | null, formData: FormData): Promise<string | null> {
    let akce: AkceStatu;
    switch (typ) {
        case 'zalozit':
        case 'pozvat': {
            const hodnota = formData.get('jmeno');
            const jmeno = typeof hodnota === 'string' ? hodnota.trim() : '';
            if (!jmeno) return LANG[7];
            if (jmeno.length > 20) return LANG[8];
            akce = { typ, jmeno };
            break;
        }
        case 'prijmout':
        case 'odmitnout':
        case 'zrusit': {
            const id = idStatuNeboPozvanky(formData.get('pozvanka'));
            if (id === null) return 'Neplatná pozvánka.';
            akce = { typ, id };
            break;
        }
        case 'opustit':
            akce = { typ };
            break;
        default:
            return 'Neplatná akce.';
    }

    const { user } = await getAktualniMesto();
    await dohonStavRequestu();
    const chyba = await provedAkciStatu(new DatabaseService().client, user.id, akce);
    if (chyba === null) revalidatePath('/game', 'layout');
    return chyba;
}
