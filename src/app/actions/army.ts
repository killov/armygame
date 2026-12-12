'use server';

import 'reflect-metadata';
import { revalidatePath } from 'next/cache';
import { getSession } from '@/lib/session';
import { DatabaseService } from '@/db/DatabaseService';
import { jeJednotkaId, TYP_POHYBU } from '@/lib/armyData';
import { zaradJednotku } from '@/services/armada';
import { jePlatnyPocet, nahledVypravy, posliVypravu, stahniPodporu } from '@/services/pohyb';
import type { Suroviny } from '@/lib/game/vzorce';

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

export async function previewArmyMovementAction(mestoId: number, cilId: number) {
  const session = await getSession();
  if (!session) return { success: false as const, error: 'Nejsi přihlášen.' };
  if (!jePlatnyPocet(mestoId) || !jePlatnyPocet(cilId)) {
    return { success: false as const, error: 'Výchozí nebo cílové město není dostupné.' };
  }
  return nahledVypravy(new DatabaseService().client, session.userId, mestoId, cilId);
}

export async function sendArmyMovementAction(
  mestoId: number, cilId: number, typ: number, jednotky: number[], naklad: Suroviny,
) {
  const session = await getSession();
  if (!session) return { success: false as const, error: 'Nejsi přihlášen.' };
  if (typ !== TYP_POHYBU.Podpora && typ !== TYP_POHYBU.Utok) {
    return { success: false as const, error: 'Tento typ výpravy není dostupný.' };
  }
  if (!jePlatnyPocet(mestoId) || !jePlatnyPocet(cilId)
    || !Array.isArray(jednotky) || jednotky.length !== 8 || !Array.from(jednotky).every(jePlatnyPocet)
    || !Array.isArray(naklad) || naklad.length !== 4 || !Array.from(naklad).every(jePlatnyPocet)) {
    return { success: false as const, error: 'Neplatné údaje výpravy.' };
  }
  const result = await posliVypravu(new DatabaseService().client, session.userId, mestoId, cilId, jednotky, naklad, typ);
  if (result.success) revalidatePath('/game', 'layout');
  return result;
}

export async function recallArmySupportAction(mestoId: number, podporaId: number) {
  const session = await getSession();
  if (!session) return { success: false as const, error: 'Nejsi přihlášen.' };
  if (!jePlatnyPocet(mestoId) || !jePlatnyPocet(podporaId)) {
    return { success: false as const, error: 'Podpora už není k dispozici.' };
  }
  const result = await stahniPodporu(new DatabaseService().client, session.userId, mestoId, podporaId);
  if (result.success) revalidatePath('/game', 'layout');
  return result;
}
