import { component } from "ironbean";
import { DatabaseService } from "../db/DatabaseService";
import { Prisma, type mapa } from "@prisma/client";
import { blockKey, cityModelTier, citySpriteTier, type BlockQuery, type MapBlock } from "../lib/game/mapBlocks";

@component
export class MapaRepository {
  constructor(private db: DatabaseService) {}

  async getBlok(blokx: number, bloky: number): Promise<mapa[]> {
    return this.db.client.mapa.findMany({ where: { blokx, bloky } });
  }

  async getMesta(): Promise<mapa[]> {
    return this.db.client.mapa.findMany({ where: { typ: 1 } });
  }

  /** Mesto::getFree — volné pole (typ 0) na souřadnicích. */
  async getFree(x: number, y: number): Promise<mapa | null> {
    return this.db.client.mapa.findFirst({ where: { x, y, typ: 0 } });
  }

  async getById(id: number): Promise<mapa | null> {
    return this.db.client.mapa.findUnique({ where: { id } });
  }

  async changedBlocks(requested: BlockQuery[]): Promise<MapBlock[]> {
    // Verze a pole musí pocházet ze stejného snapshotu i při paralelním založení města.
    return this.db.client.$transaction(async (tx) => {
      const versions = await tx.mapa_bloky.findMany({
        where: { OR: requested.map(({ x, y }) => ({ x, y })) },
        select: { x: true, y: true, verze: true },
      });
      const known = new Map(versions.map((block) => [blockKey(block), block.verze]));
      const blocks = new Map<string, MapBlock>();
      for (const block of requested) {
        const version = known.get(blockKey(block)) ?? 0;
        if (version !== block.version) blocks.set(blockKey(block), { x: block.x, y: block.y, version, tiles: [], states: {} });
      }
      if (blocks.size === 0) return [];

      const tiles = await tx.mapa.findMany({
        where: { OR: [...blocks.values()].map(({ x, y }) => ({ blokx: x, bloky: y })) },
        select: { id: true, x: true, y: true, blokx: true, bloky: true, typ: true, hrana: true, stat: true, hranice: true },
        orderBy: [{ y: 'desc' }, { x: 'asc' }],
      });
      const ids = tiles.filter(({ typ }) => typ === 1).map(({ id }) => id);
      const stateIds = [...new Set(tiles.map(({ stat }) => stat).filter(Boolean))];
      const cities = ids.length ? await tx.mesto.findMany({
        where: { id: { in: ids }, typ: 1 },
        select: { id: true, jmeno: true, populace: true },
      }) : [];
      const states = stateIds.length ? await tx.stat.findMany({
        where: { id: { in: stateIds } },
        select: { id: true, jmeno: true },
      }) : [];
      const byCityId = new Map(cities.map(({ id, jmeno, populace }) => [id, {
        id, name: jmeno, tier: citySpriteTier(populace), modelTier: cityModelTier(populace),
      }]));
      const byStateId = new Map(states.map(({ id, jmeno }) => [id, jmeno]));

      for (const { id, blokx, bloky, ...tile } of tiles) {
        const block = blocks.get(blockKey({ x: blokx, y: bloky }))!;
        block.tiles.push({ ...tile, city: byCityId.get(id) ?? null });
        const state = byStateId.get(tile.stat);
        if (state !== undefined) block.states[tile.stat] = state;
      }
      return [...blocks.values()];
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }
}
