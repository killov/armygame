'use server';

import 'reflect-metadata';
import { revalidatePath } from 'next/cache';
import { getSession } from '@/lib/session';
import { DatabaseService } from '@/db/DatabaseService';
import { jeJednotkaId } from '@/lib/armyData';
import { zaradJednotku } from '@/services/armada';

async function zarad(mestoId: number, jednotkaId: number, pocet: number, vyzkum: boolean) {
  const session = await getSession();
  if (!session) return { success: false, error: 'Nejsi přihlášen' };
  if (!jeJednotkaId(jednotkaId)) return { success: false, error: 'Neznámý typ jednotky' };
  if (!Number.isInteger(mestoId) || mestoId < 0 || mestoId > 2_147_483_647) {
    return { success: false, error: 'Město nenalezeno' };
  }
  if (!Number.isSafeInteger(pocet) || pocet < 1) return { success: false, error: 'Neplatný počet jednotek' };

  const result = await zaradJednotku(new DatabaseService().client, session.userId, mestoId, jednotkaId, pocet, vyzkum);
  if (result.success) revalidatePath('/game', 'layout');
  return result;
}

export async function startUnitResearchAction(mestoId: number, jednotkaId: number) {
  return zarad(mestoId, jednotkaId, 1, true);
}

export async function trainUnitsAction(mestoId: number, jednotkaId: number, pocet: number) {
  return zarad(mestoId, jednotkaId, pocet, false);
}
