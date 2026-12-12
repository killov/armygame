'use server';

import 'reflect-metadata';
import type { users } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { getSession } from '@/lib/session';
import { DatabaseService } from '@/db/DatabaseService';
import { jeVyzkumId, vyzkumCena, vyzkumCas, vyzkumPozadavky } from '@/lib/vyzkumData';
import { HODNOTY } from '@/lib/game/data';
import { penize } from '@/lib/game/vzorce';
import { unixNow } from '@/services/engine';
import { zamkniMesto } from '@/services/engine/mesto';
import { vTransakci } from '@/services/engine/transakce';

export async function startResearchAction(mestoId: number, vyzkumId: number) {
  const session = await getSession();
  if (!session) return { success: false, error: 'Nejsi přihlášen' };
  if (!jeVyzkumId(vyzkumId)) return { success: false, error: 'Neznámý výzkum' };
  if (!Number.isInteger(mestoId) || mestoId < 0 || mestoId > 2_147_483_647) {
    return { success: false, error: 'Město nenalezeno' };
  }

  const result = await vTransakci(new DatabaseService().client, async tx => {
    const mesto = await zamkniMesto(tx, mestoId);
    if (!mesto || mesto.user !== session.userId) return { success: false, error: 'Nemáš přístup k tomuto městu' };
    const [user] = await tx.$queryRaw<users[]>`
      SELECT * FROM users WHERE id = ${session.userId} FOR UPDATE`;
    if (!user) return { success: false, error: 'Uživatel nenalezen' };

    const level = user[`v${vyzkumId}`];
    if (level >= HODNOTY.vyzkum[vyzkumId].maximum) return { success: false, error: 'Výzkum je na maximální úrovni' };
    const chybi = vyzkumPozadavky(vyzkumId, mesto, user);
    if (chybi.length) return { success: false, error: `Nesplněné požadavky: ${chybi.join(', ')}` };
    const cena = vyzkumCena(vyzkumId, level);
    const zustatek = penize(user.penize, user.banka);
    if (zustatek < cena) return { success: false, error: 'Nedostatek peněz' };
    if (await tx.akce.findFirst({ where: { user: user.id, typ: 2 }, select: { id: true } })) {
      return { success: false, error: 'Již probíhá výzkum' };
    }

    const delka = vyzkumCas(vyzkumId, level, mesto.b7);
    const konec = unixNow() + delka;
    await tx.users.update({ where: { id: user.id }, data: { penize: zustatek - cena } });
    await tx.akce.create({
      data: {
        user: user.id, cil: 0, budova: vyzkumId, delka, cas: konec, dokonceni: konec, typ: 2,
        typ_jednotky: 0, j1: 0, j2: 0, j3: 0, j4: 0, j5: 0, j6: 0, j7: 0, j8: 0,
      },
    });
    return { success: true };
  });
  if (result.success) revalidatePath('/game', 'layout');
  return result;
}
