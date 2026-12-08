'use server';
import 'reflect-metadata';
import { getSession } from '@/lib/session';
import { revalidatePath } from 'next/cache';
import { DatabaseService } from '@/db/DatabaseService';
import { MestoRepository } from '@/repositories/MestoRepository';
import { AkceRepository } from '@/repositories/AkceRepository';
import { BattleService } from '@/services/BattleService';

export async function sendAttackAction(
  fromMestoId: number,
  toMestoId: number,
  units: Record<number, number>,
): Promise<{ success: boolean; error?: string }> {
  const session = await getSession();
  if (!session) return { success: false, error: 'Nejsi přihlášen' };

  const entries = units && typeof units === 'object' ? Object.entries(units) : [];
  if (entries.length === 0 || entries.some(([type, count]) => !/^[1-8]$/.test(type)
    || !Number.isInteger(count) || count < 1 || count > 2_147_483_647)) {
    return { success: false, error: 'Zadej platný počet jednotek.' };
  }

  const db = new DatabaseService();
  const mestoRepo = new MestoRepository(db);
  const akceRepo = new AkceRepository(db);
  const battleService = new BattleService(mestoRepo, akceRepo, db);

  const result = await battleService.sendAttack(session.userId, fromMestoId, toMestoId, units);

  if (result.success) {
    revalidatePath('/game/mapa');
    revalidatePath('/game/pohyb');
  }

  return result;
}
