import type { users } from '@prisma/client';
import type { Tx } from './transakce';

export async function zamkniUcet(tx: Tx, userId: number) {
  const [ucet] = await tx.$queryRaw<Pick<users, 'penize' | 'banka'>[]>`
    SELECT penize, banka FROM users WHERE id = ${userId} FOR UPDATE`;
  return ucet;
}
