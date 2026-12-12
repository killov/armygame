import { Prisma } from "@prisma/client";
import { blockKey, type BlockPosition } from "../lib/game/mapBlocks";

/** Volat ve stejné transakci jako zápis dat, která mapa vykresluje. */
export async function bumpMapBlocks(tx: Prisma.TransactionClient, positions: readonly BlockPosition[]): Promise<void> {
    const distinct = [...new Map(positions.map((position) => [blockKey(position), position])).values()];
    if (distinct.length === 0) return;
    await tx.$executeRaw`
        UPDATE mapa_bloky SET verze = verze + 1
        WHERE (x, y) IN (${Prisma.join(distinct.map(({ x, y }) => Prisma.sql`(${x}, ${y})`))})`;
}
