import { component } from 'ironbean';
import { Prisma, type mesto } from '@prisma/client';
import { DatabaseService } from '../db/DatabaseService';
import { nabidkaStavby, stavebniFronta } from '../lib/game/stavby';
import { BUDOVA_IDS, jeBudovaId, type Suroviny } from '../lib/game/vzorce';
import { spotrebaJednotek, stavSurovin, surovinyPricti, surovinyRefresh, zamkniMesto } from './engine/mesto';
import { vTransakci } from './engine/transakce';
import { frontaJednotek, volnaPopulace } from './armada';

function produkceMesta(m: mesto): Suroviny {
  return [m.surovina1_produkce, m.surovina2_produkce, m.surovina3_produkce, m.surovina4_produkce];
}

export type VysledekStavby = { success: true } | { success: false; error: string };

@component
export class CityService {
  constructor(private db: DatabaseService) {}

  async getResources(mestoId: number) {
    const m = await this.db.client.mesto.findUnique({ where: { id: mestoId } });
    if (!m) throw new Error(`Město ${mestoId} nenalezeno`);
    const [s1, s2, s3, s4] = stavSurovin(m, Math.floor(Date.now() / 1000));
    return { s1, s2, s3, s4, sklad: m.sklad, populace: m.populace };
  }

  /** Tržiště zatím účtuje přímo z uložených zásob. */
  async refreshLegacyResources(userId: number, mestoId: number): Promise<void> {
    await vTransakci(this.db.client, async tx => {
      const m = await zamkniMesto(tx, mestoId);
      if (!m || m.user !== userId) return;
      const now = Math.max(Math.floor(Date.now() / 1000), m.suroviny_time);
      const [s1, s2, s3, s4] = stavSurovin(m, now);
      await tx.mesto.update({
        where: { id: mestoId },
        data: { surovina1: s1, surovina2: s2, surovina3: s3, surovina4: s4, suroviny_time: now },
      });
    });
  }

  async getBuildingOverview(userId: number, mestoId: number, sArmanniSpotrebou = false, sVycvikem = false) {
    // Úrovně a fronta musí pocházet ze stejného snapshotu, i když worker právě dokončuje stavbu.
    return this.db.client.$transaction(async tx => {
      const m = await tx.mesto.findFirst({ where: { id: mestoId, user: userId } });
      if (!m) return null;
      const user = await tx.users.findUnique({ where: { id: userId } });
      if (!user) return null;
      const akce = await tx.akce.findMany({ where: { mesto: mestoId }, orderBy: { dokonceni: 'asc' } });
      const now = Math.floor(Date.now() / 1000);
      const zasoby = stavSurovin(m, now);
      const produkce = produkceMesta(m);
      const fronta = stavebniFronta(m, akce);
      const nabidky = BUDOVA_IDS.map(id => nabidkaStavby(id, m, user, fronta, zasoby, produkce, m.sklad));
      const armanniSpotreba = sArmanniSpotrebou ? await spotrebaJednotek(tx, m) : 0;
      const frontaVycviku = sVycvikem ? frontaJednotek(akce) : [];
      const volniObyvatele = sVycvikem ? await volnaPopulace(tx, m, frontaVycviku) : 0;
      return { mesto: m, user, now, zasoby, produkce, fronta, nabidky, armanniSpotreba, frontaVycviku, volniObyvatele };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async startBuilding(userId: number, mestoId: number, buildingId: number): Promise<VysledekStavby> {
    if (!jeBudovaId(buildingId)) return { success: false, error: 'Neznámá budova' };
    if (!Number.isSafeInteger(mestoId) || mestoId < 0 || mestoId > 2_147_483_647) {
      return { success: false, error: 'Město nenalezeno' };
    }

    return vTransakci(this.db.client, async tx => {
      const m = await zamkniMesto(tx, mestoId);
      if (!m) return { success: false, error: 'Město nenalezeno' };
      if (m.user !== userId) return { success: false, error: 'Nemáš přístup k tomuto městu' };
      const user = await tx.users.findUnique({ where: { id: userId } });
      if (!user) return { success: false, error: 'Nejsi přihlášen' };

      const akce = await tx.akce.findMany({ where: { mesto: mestoId, typ: 1 } });
      const fronta = stavebniFronta(m, akce);
      const now = Math.floor(Date.now() / 1000);
      const nabidka = nabidkaStavby(buildingId, m, user, fronta, stavSurovin(m, now), produkceMesta(m), m.sklad);
      if (nabidka.chyba) return { success: false, error: nabidka.chyba };

      const dokonceni = (fronta.at(-1)?.konec ?? now) + nabidka.delka;
      const [s1, s2, s3, s4] = nabidka.cena;
      await surovinyRefresh(tx, m, now);
      await surovinyPricti(tx, mestoId, [-s1, -s2, -s3, -s4]);
      await tx.akce.create({
        data: {
          user: userId, mesto: mestoId, cil: mestoId, budova: buildingId, delka: nabidka.delka,
          cas: dokonceni, dokonceni, typ: 1, typ_jednotky: 0,
          obchodniku: 0, surovina1: 0, surovina2: 0, surovina3: 0, surovina4: 0,
          j1: 0, j2: 0, j3: 0, j4: 0, j5: 0, j6: 0, j7: 0, j8: 0,
        },
      });
      return { success: true };
    });
  }
}
