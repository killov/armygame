'use server';

import 'reflect-metadata';
import { getSession } from '@/lib/session';
import { revalidatePath } from 'next/cache';
import { DatabaseService } from '@/db/DatabaseService';
import { OBCHOD, type DruhObchodu } from '@/lib/game/obchod';
import type { Suroviny } from '@/lib/game/vzorce';
import { dohonStavRequestu } from '@/services/engine/request';
import { jeIdMesta, zaradObchod, type VysledekObchodu } from '@/services/obchod';

function cislo(form: FormData, name: string, prazdne = NaN): number {
  const hodnota = form.get(name);
  return typeof hodnota === 'string' && hodnota.trim() ? Number(hodnota) : prazdne;
}

export async function tradeAction(
  mestoId: number, druh: DruhObchodu, cilId: number | null, form: FormData,
): Promise<VysledekObchodu> {
  const session = await getSession();
  if (!session) return { success: false, error: 'Nejsi přihlášen' };
  if (!jeIdMesta(mestoId)) return { success: false, error: 'Město nenalezeno' };
  if (druh !== OBCHOD.Prodej && druh !== OBCHOD.Nakup && druh !== OBCHOD.Preprava) {
    return { success: false, error: 'Neplatný druh obchodu' };
  }

  const naklad: Suroviny = [cislo(form, 's1', 0), cislo(form, 's2', 0), cislo(form, 's3', 0), cislo(form, 's4', 0)];
  const cil = cilId === null ? { x: cislo(form, 'cilX'), y: cislo(form, 'cilY') } : { id: cilId };
  await dohonStavRequestu();
  const vysledek = await zaradObchod(new DatabaseService().client, session.userId, mestoId,
    druh === OBCHOD.Preprava ? { druh, naklad, cil } : { druh, naklad });
  if (vysledek.success) revalidatePath('/game', 'layout');
  return vysledek;
}
