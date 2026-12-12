'use server';

import 'reflect-metadata';
import { getSession } from '@/lib/session';
import { revalidatePath } from 'next/cache';
import { DatabaseService } from '@/db/DatabaseService';
import { CityService, type VysledekStavby } from '@/services/CityService';
import { dohonStavRequestu } from '@/services/engine/request';

export async function startBuildingAction(
  mestoId: number,
  buildingId: number
): Promise<VysledekStavby> {
  const session = await getSession();
  if (!session) return { success: false, error: 'Nejsi přihlášen' };

  await dohonStavRequestu();
  const result = await new CityService(new DatabaseService()).startBuilding(session.userId, mestoId, buildingId);

  if (result.success) {
    revalidatePath('/game', 'layout');
  }

  return result;
}
