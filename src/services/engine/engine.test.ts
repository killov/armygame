// Integrační testy herních událostí proti MySQL (testovací DB vedle vývojové, viz testDb.ts).
import 'reflect-metadata';
import type { akce, mapa, mesto, podpory, users } from '@prisma/client';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BEZ_NAKLADU, TYP_POHYBU } from '../../lib/armyData';
import { HODNOTY } from '../../lib/game/data';
import { spocitejMapuStatu } from '../../lib/game/mapaStatu';
import { DELKA_OBCHODU, OBCHOD, TYP_OBCHODU } from '../../lib/game/obchod';
import { banka, budovaCas, budovaCena, budovaObyvatele, produkce } from '../../lib/game/vzorce';
import { MapaRepository } from '../../repositories/MapaRepository';
import { MestoRepository } from '../../repositories/MestoRepository';
import { CityFoundingService } from '../CityFoundingService';
import { CityService } from '../CityService';
import { zaradJednotku } from '../armada';
import { zaradObchod } from '../obchod';
import { nactiTrasu, posliVypravu, stahniPodporu } from '../pohyb';
import { dohonStav, zpracujUlohy } from '.';
import { zpracujAkce } from './akce';
import { stavSurovin } from './mesto';
import { pripravTestDb, radek, vycistiTestDb } from './testDb';
import { ULOHA } from './ulohy';

const NOW = 1_700_000_000;
const MESTO = 100;
const HRAC = 1;

let url: string;
let prisma: PrismaClient;

beforeAll(async () => {
  url = await pripravTestDb();
  prisma = new PrismaClient({ datasourceUrl: url });
}, 120_000);

afterAll(() => prisma?.$disconnect());

beforeEach(async () => {
  await vycistiTestDb(prisma);
  await prisma.users.create({ data: radek<users>('users', { id: HRAC, jmeno: 'hrac', penize: 500, banka: 1000 }) });
  await zalozMesto(MESTO);
});

function zalozMesto(id: number, data: Partial<mesto> = {}) {
  return prisma.mesto.create({
    data: radek<mesto>('mesto', {
      id,
      typ: 1,
      user: HRAC,
      surovina1: 1000,
      surovina2: 1000,
      surovina3: 1000,
      surovina4: 1000,
      sklad: 10_000,
      suroviny_time: NOW - 1000,
      ...data,
    }),
  });
}

function zalozAkci(data: Partial<akce>) {
  return prisma.akce.create({ data: radek<akce>('akce', { user: HRAC, mesto: MESTO, cil: MESTO, ...data }) });
}

const mestoPo = (id = MESTO) => prisma.mesto.findUniqueOrThrow({ where: { id } });
const hracPo = () => prisma.users.findUniqueOrThrow({ where: { id: HRAC } });

describe('bloky mapy', () => {
  it('vrátí skutečný terén, nezměněný blok přeskočí a při založení i přejmenování zvedne verzi', async () => {
    const newPlayer = 2;
    await prisma.users.create({ data: radek<users>('users', { id: newPlayer, jmeno: 'novyhrac' }) });
    await prisma.mesto.update({ where: { id: MESTO }, data: { x: -10, y: -10 } });
    await prisma.mapa_bloky.createMany({ data: [{ x: 0, y: 0, verze: 3 }, { x: 1, y: 0, verze: 7 }] });
    // Při počtu 0 padne výběr v severovýchodním kvadrantu vždy na jedno z těchto polí.
    await prisma.mapa.createMany({
      data: [
        radek<mapa>('mapa', { x: 0, y: 1 }),
        radek<mapa>('mapa', { x: 1, y: 0 }),
        radek<mapa>('mapa', { x: 3, y: 4, typ: 3, hrana: 5 }),
      ],
    });

    const db = { client: prisma };
    const mapaRepo = new MapaRepository(db);
    const mestoRepo = new MestoRepository(db);
    const unknown = { x: 0, y: 0, version: null };
    const known = { ...unknown, version: 3 };
    const [initial] = await mapaRepo.changedBlocks([unknown]);
    expect(initial.version).toBe(3);
    expect(initial.tiles).toContainEqual({ x: 3, y: 4, typ: 3, hrana: 5, stat: 0, hranice: 0, city: null });
    expect(await mapaRepo.changedBlocks([known])).toEqual([]);

    const id = await new CityFoundingService(mestoRepo, mapaRepo, db).zalozMesto(newPlayer, 'novyhrac', 'Nové', 0);
    const changed = await mapaRepo.changedBlocks([known, { x: 1, y: 0, version: 7 }]);
    expect(changed).toHaveLength(1);
    expect(changed[0].version).toBe(4);
    expect(changed[0].tiles).toContainEqual(expect.objectContaining({ typ: 1, city: { id, name: 'Nové', tier: 0, modelTier: 0 } }));

    await mestoRepo.rename(await prisma.mesto.findUniqueOrThrow({ where: { id } }), 'Přejmenované');
    const [renamed] = await mapaRepo.changedBlocks([{ ...known, version: 4 }]);
    expect(renamed.version).toBe(5);
    expect(renamed.tiles).toContainEqual(expect.objectContaining({ city: { id, name: 'Přejmenované', tier: 0, modelTier: 0 } }));
  });
});

describe('zadání stavby', () => {
  it('účtuje opakované stavby podle cílové úrovně a při souběhu nepřekročí tři sloty', async () => {
    const cityService = new CityService({ client: prisma });
    const results = await Promise.all(Array.from({ length: 4 }, () =>
      cityService.startBuilding(HRAC, MESTO, 2),
    ));
    expect(results.filter(result => result.success)).toHaveLength(3);
    expect(results).toContainEqual({ success: false, error: 'Fronta staveb je plná (max 3)' });
    const queue = await prisma.akce.findMany({ where: { mesto: MESTO, typ: 1 }, orderBy: { cas: 'asc' } });
    expect(queue.map(a => a.delka)).toEqual([1, 2, 3].map(lvl => budovaCas(0, 2, lvl)));
    expect(queue.map(a => a.cas)).toEqual(queue.map(a => a.dokonceni));
    expect(queue[1].dokonceni).toBe(queue[0].dokonceni + budovaCas(0, 2, 2));
    expect(queue[2].dokonceni).toBe(queue[1].dokonceni + budovaCas(0, 2, 3));
    const levels = [1, 2, 3].map(lvl => budovaCena(2, lvl));
    expect(await mestoPo()).toMatchObject({
      b2: 0,
      surovina1: levels.reduce((zbyva, cena) => zbyva - cena[0], 1000),
      surovina2: levels.reduce((zbyva, cena) => zbyva - cena[1], 1000),
      surovina3: 1000,
      surovina4: 1000,
    });
  });

  it('cizí město, nesplněný požadavek a nedostatek zásob neprovedou zápis', async () => {
    const cityService = new CityService({ client: prisma });
    await prisma.mesto.update({ where: { id: MESTO }, data: { surovina2: 0 } });
    const pred = await mestoPo();
    expect(await cityService.startBuilding(HRAC + 1, MESTO, 2)).toEqual({
      success: false, error: 'Nemáš přístup k tomuto městu',
    });
    expect(await cityService.startBuilding(HRAC, MESTO, 5)).toMatchObject({
      success: false, error: expect.stringContaining('Nesplněný požadavek'),
    });
    expect(await cityService.startBuilding(HRAC, MESTO, 2)).toMatchObject({
      success: false, error: expect.stringContaining('Nedostatek surovin'),
    });
    await cityService.getResources(MESTO);
    expect(await mestoPo()).toEqual(pred);
    expect(await prisma.akce.count()).toBe(0);
  });
});

describe('zadání jednotek', () => {
  it('účtuje výzkum a výcvik a při souběhu rezervuje populaci jen jednou', async () => {
    await prisma.mesto.update({ where: { id: MESTO }, data: { b10: 1, j1: 1, v3: 1 } });
    await expect(zaradJednotku(prisma, HRAC, MESTO, 1, 1, true)).resolves.toMatchObject({ success: false });
    await expect(zaradJednotku(prisma, HRAC, MESTO, 2, 1, false)).resolves.toMatchObject({ success: false });
    await expect(zaradJednotku(prisma, HRAC, MESTO, 2, 1, true)).resolves.toEqual({ success: true });

    const pokusy = await Promise.all([
      zaradJednotku(prisma, HRAC, MESTO, 3, 2, false),
      zaradJednotku(prisma, HRAC, MESTO, 3, 2, false),
    ]);
    expect(pokusy.filter(pokus => pokus.success)).toHaveLength(1);
    const [vyzkum, vycvik] = await prisma.akce.findMany({ orderBy: { cas: 'asc' } });
    expect(vyzkum).toMatchObject({ typ: 4, obchodniku: 2, budova: 1 });
    expect(vycvik).toMatchObject({
      typ: 5, obchodniku: 3, budova: 1, surovina1: 2, delka: 10,
      cas: vyzkum.dokonceni + 10, dokonceni: vyzkum.dokonceni + 20,
    });
    expect(await mestoPo()).toMatchObject({ surovina2: 700, surovina4: 700, j3: 0 });
  });
});

describe('zpracujAkce', () => {
  it('1: dokončí budovu, přepočítá produkci a naplánuje statistiku', async () => {
    await zalozAkci({ typ: 1, budova: 2, cas: NOW - 10 });

    expect(await zpracujAkce(prisma, NOW)).toBe(1);

    const m = await mestoPo();
    expect(m.b2).toBe(1);
    expect(m.surovina1_produkce).toBe(produkce(1, 1));
    expect(m.populace).toBe(budovaObyvatele(2, 1));
    // Suroviny se dopočítaly k času dokončení, ne k času zpracování.
    expect(m.suroviny_time).toBe(NOW - 10);
    expect(await prisma.akce.count()).toBe(0);
    expect(await prisma.tasks.findMany({ select: { typ: true } })).toEqual([{ typ: ULOHA.Statistika }]);
    expect(await prisma.realtime_event.findMany({ select: { userId: true, kind: true, data: true } }))
      .toEqual([{ userId: HRAC, kind: 'akce_done', data: { text: 'Stavba dokončena.' } }]);
  });

  it('1: banka zvedne kapacitu hráče a peníze nad ni propadnou', async () => {
    await prisma.users.update({ where: { id: HRAC }, data: { penize: 5000, banka: 5000 } });
    await zalozAkci({ typ: 1, budova: 8, cas: NOW - 10 });

    await zpracujAkce(prisma, NOW);

    expect(await hracPo()).toMatchObject({ banka: banka(1), penize: banka(1) });
  });

  it('2: zvýší úroveň výzkumu hráče', async () => {
    await zalozAkci({ typ: 2, budova: 3, cas: NOW - 10 });

    await zpracujAkce(prisma, NOW);

    expect((await hracPo()).v3).toBe(1);
  });

  it('3: doručí obchod — peníze hráči, suroviny městu', async () => {
    await prisma.mesto.update({ where: { id: MESTO }, data: { sklad: 1000 } });
    await zalozAkci({ typ: 3, user: null, budova: 1, surovina1: 300, cas: NOW - 10 });
    await zalozAkci({ typ: 3, cil: 0, budova: 2, surovina1: 1, surovina2: 2, surovina3: 3, surovina4: 4, cas: NOW - 5 });

    expect(await zpracujAkce(prisma, NOW)).toBe(2);

    expect((await hracPo()).penize).toBe(800);
    expect(await mestoPo()).toMatchObject({ surovina1: 1001, surovina2: 1002, surovina3: 1003, surovina4: 1004 });
  });

  it('3: rezervace nákupu započítá produkci do času doručení', async () => {
    const hodiny = vi.spyOn(Date, 'now').mockReturnValue(NOW * 1000);
    try {
      const zaklad = { b9: 1, suroviny_time: NOW, surovina1_produkce: 3600 };
      await prisma.mesto.update({ where: { id: MESTO }, data: { ...zaklad, sklad: 1000 + DELKA_OBCHODU } });
      const nakup = { druh: OBCHOD.Nakup, naklad: [1, 0, 0, 0] } as const;
      expect(await zaradObchod(prisma, HRAC, MESTO, nakup)).toEqual({ success: false, error: 'Sklad je plný' });
      expect((await hracPo()).penize).toBe(500);
      const kapacita = 1001 + DELKA_OBCHODU;
      await prisma.mesto.update({ where: { id: MESTO }, data: { sklad: kapacita } });
      expect(await zaradObchod(prisma, HRAC, MESTO, nakup)).toEqual({ success: true });
      const prijezd = NOW + DELKA_OBCHODU;
      expect(await zpracujAkce(prisma, prijezd)).toBe(1);
      expect(stavSurovin(await mestoPo(), prijezd)[0]).toBe(kapacita);
    } finally {
      hodiny.mockRestore();
    }
  });

  it('3: zařazený prodej obsadí obchodníka, při doručení připíše peníze do kapacity banky', async () => {
    await prisma.mesto.update({ where: { id: MESTO }, data: { b9: 1 } });
    await prisma.users.update({ where: { id: HRAC }, data: { banka: 550 } });
    const prodej = { druh: OBCHOD.Prodej, naklad: [101, 0, 0, 0] } as const;
    const paralelni = await Promise.all([
      zaradObchod(prisma, HRAC, MESTO, prodej),
      zaradObchod(prisma, HRAC, MESTO, prodej),
    ]);
    expect(paralelni).toContainEqual({ success: true });
    expect(paralelni).toContainEqual({ success: false, error: 'Žádný volný obchodník' });
    const akce = await prisma.akce.findFirstOrThrow({ where: { typ: TYP_OBCHODU } });
    expect(akce).toMatchObject({ budova: OBCHOD.Prodej, surovina1: 80, obchodniku: 1 });
    expect((await mestoPo()).surovina1).toBe(899);
    expect((await hracPo()).penize).toBe(500);
    expect(await zpracujAkce(prisma, akce.cas! - 1)).toBe(0);
    expect(await zpracujAkce(prisma, akce.cas!)).toBe(1);
    expect(await zpracujAkce(prisma, akce.cas!)).toBe(0);
    expect((await hracPo()).penize).toBe(550);
    expect(await zaradObchod(prisma, HRAC, MESTO, prodej)).toEqual({ success: true });
  });

  it('3: nákup vyžaduje místo i peníze a odečte peníze až při úspěšném zařazení', async () => {
    await prisma.mesto.update({ where: { id: MESTO }, data: { b9: 2, sklad: 1100 } });
    const nakup = { druh: OBCHOD.Nakup, naklad: [99, 2, 0, 0] } as const;
    await prisma.users.update({ where: { id: HRAC }, data: { penize: 1 } });
    expect(await zaradObchod(prisma, HRAC, MESTO, nakup)).toEqual({ success: false, error: 'Nedostatek peněz' });
    await prisma.users.update({ where: { id: HRAC }, data: { penize: 500 } });
    expect(await zaradObchod(prisma, HRAC, MESTO, { druh: OBCHOD.Nakup, naklad: [101, 0, 0, 0] }))
      .toEqual({ success: false, error: 'Sklad je plný' });
    expect(await zaradObchod(prisma, HRAC, MESTO, nakup)).toEqual({ success: true });
    expect(await zaradObchod(prisma, HRAC, MESTO, nakup)).toEqual({ success: false, error: 'Sklad je plný' });
    expect((await hracPo()).penize).toBe(374);
    expect((await mestoPo()).surovina1).toBe(1000);
    const akce = await prisma.akce.findFirstOrThrow({ where: { typ: TYP_OBCHODU } });
    expect(await zpracujAkce(prisma, akce.cas!)).toBe(1);
    expect(await mestoPo()).toMatchObject({ surovina1: 1099, surovina2: 1002 });
  });

  it('3: souběžné přepravy rezervují cílový sklad a doručí do cizího města s id 0', async () => {
    await prisma.mesto.update({ where: { id: MESTO }, data: { b9: 1 } });
    await zalozMesto(200, { b9: 1 });
    await zalozMesto(0, { user: 2, sklad: 1050, x: -3, y: 7 });
    const naklad = [40, 0, 0, 0] as const;
    const prepravy = await Promise.all([
      zaradObchod(prisma, HRAC, MESTO, { druh: OBCHOD.Preprava, cil: { x: -3, y: 7 }, naklad }),
      zaradObchod(prisma, HRAC, 200, { druh: OBCHOD.Preprava, cil: { id: 0 }, naklad }),
    ]);
    expect(prepravy).toContainEqual({ success: true });
    expect(prepravy).toContainEqual({ success: false, error: 'Cílový sklad je plný' });
    const akce = await prisma.akce.findFirstOrThrow({ where: { typ: TYP_OBCHODU } });
    expect((await mestoPo(akce.mesto!)).surovina1).toBe(960);
    expect((await mestoPo(0)).surovina1).toBe(1000);
    expect(await zpracujAkce(prisma, akce.cas!)).toBe(1);
    expect((await mestoPo(0)).surovina1).toBe(1040);
    expect((await mestoPo(akce.mesto!)).surovina1).toBe(960);
  });

  it('4: vyzkoumá jednotku ve městě', async () => {
    await zalozAkci({ typ: 4, obchodniku: 5, cas: NOW - 10 });

    await zpracujAkce(prisma, NOW);

    expect((await mestoPo()).v5).toBe(1);
  });

  it('5: cvičí po kusech a zbytek dávky nechá ve frontě pod stejným id', async () => {
    const { id } = await zalozAkci({ typ: 5, obchodniku: 2, surovina1: 3, delka: 10, cas: NOW - 15 });

    // Kusy v NOW-15 a NOW-5, třetí až v NOW+5.
    expect(await zpracujAkce(prisma, NOW)).toBe(2);

    expect((await mestoPo()).j2).toBe(2);
    expect(await prisma.akce.findMany()).toMatchObject([{ id, surovina1: 1, cas: NOW + 5 }]);
    expect(await prisma.realtime_event.count()).toBe(0);

    await zpracujAkce(prisma, NOW + 5);

    expect((await mestoPo()).j2).toBe(3);
    expect(await prisma.akce.count()).toBe(0);
    expect(await prisma.realtime_event.findMany({ select: { userId: true, kind: true, data: true } }))
      .toEqual([{ userId: HRAC, kind: 'akce_done', data: { text: 'Výcvik dokončen.' } }]);
  });

  it('6: podpora dorazí do cíle i s nákladem; pozdější útok zatím zůstane na cestě', async () => {
    const CIL = 200;
    await zalozMesto(CIL, { user: 2 });
    const podpora = await zalozAkci({ typ: 6, typ_jednotky: 1, cil: CIL, j1: 5, j6: 2, surovina4: 50, cas: NOW - 10 });
    await prisma.pohyb.create({ data: { akce: podpora.id, x: 1, y: 1, cas: NOW - 20 } });
    const utok = await zalozAkci({ typ: 6, typ_jednotky: 0, cil: CIL, j1: 3, cas: NOW - 10, dokonceni: NOW + 10 });

    expect(await zpracujAkce(prisma, NOW)).toBe(1);

    expect(await prisma.podpory.findMany()).toMatchObject([{ mesto: MESTO, kde: CIL, j1: 5, j6: 2, surovina4: 50 }]);
    expect(await prisma.pohyb.count()).toBe(0);
    expect(await prisma.akce.findMany({ select: { id: true } })).toEqual([{ id: utok.id }]);
    // Cílové město živí podporu: spotřeba pěchoty v ní jde z jeho produkce jídla.
    expect((await mestoPo(CIL)).surovina4_produkce).toBe(produkce(4, 0) - 5 * HODNOTY.jednotky[1].spotreba);
  });

  it('druhá podpora ze stejného města se přičte k existující', async () => {
    const CIL = 200;
    await zalozMesto(CIL, { user: 2 });
    await prisma.podpory.create({ data: radek<podpory>('podpory', { mesto: MESTO, kde: CIL, j1: 1, surovina1: 10 }) });
    await zalozAkci({ typ: 6, typ_jednotky: 1, cil: CIL, j1: 5, surovina1: 5, cas: NOW - 10 });

    await zpracujAkce(prisma, NOW);

    expect(await prisma.podpory.findMany()).toMatchObject([{ j1: 6, surovina1: 15 }]);
  });

  it('podpora cestou tam i zpět uchová jednotky a náklad a nejde stáhnout dvakrát', async () => {
    const cil = await zalozMesto(200, { user: 2, x: 1, y: 1 });
    const start = await prisma.mesto.update({ where: { id: MESTO }, data: { j3: 3 } });
    const pocty = [0, 0, 2, 0, 0, 0, 0, 0];
    expect(await posliVypravu(prisma, HRAC, MESTO, cil.id, pocty, [61, 0, 0, 0], TYP_POHYBU.Podpora)).toMatchObject({
      success: false,
    });
    expect(await prisma.akce.count()).toBe(0);

    expect(await posliVypravu(prisma, HRAC, MESTO, cil.id, pocty, [30, 0, 0, 0], TYP_POHYBU.Podpora)).toEqual({ success: true });
    expect(await mestoPo()).toMatchObject({ j3: 1, surovina1: start.surovina1 - 30 });
    const tam = await prisma.akce.findFirstOrThrow();
    expect(tam).toMatchObject({ mesto: MESTO, odkud: MESTO, cil: cil.id, j3: 2, surovina1: 30 });
    expect(await prisma.pohyb.findFirstOrThrow()).toMatchObject({ akce: tam.id, x: 1, y: 1, cas: tam.cas });

    expect(await zpracujAkce(prisma, tam.dokonceni)).toBe(1);
    const podpora = await prisma.podpory.findFirstOrThrow();
    expect(podpora).toMatchObject({ mesto: MESTO, kde: cil.id, j3: 2, surovina1: 30 });
    expect(await stahniPodporu(prisma, cil.user, MESTO, podpora.id)).toMatchObject({ success: false });
    const vysledky = await Promise.all([
      stahniPodporu(prisma, HRAC, MESTO, podpora.id),
      stahniPodporu(prisma, HRAC, MESTO, podpora.id),
    ]);
    expect(vysledky.filter(result => result.success)).toHaveLength(1);
    expect(await prisma.podpory.count()).toBe(0);

    const zpet = await prisma.akce.findFirstOrThrow();
    expect(zpet).toMatchObject({ mesto: MESTO, odkud: cil.id, cil: MESTO, j3: 2, surovina1: 30 });
    const predNavratem = stavSurovin(await mestoPo(), zpet.dokonceni)[0];
    expect(await zpracujAkce(prisma, zpet.dokonceni)).toBe(1);
    expect(await mestoPo()).toMatchObject({ j3: 3, surovina1: predNavratem + 30 });
    expect(await prisma.podpory.count()).toBe(0);
    expect(await prisma.pohyb.count()).toBe(0);
  });

  it('současné náhledy sdílí jeden záznam cache pro každý směr', async () => {
    const start = { x: 0, y: 0 };
    const cil = { x: 2, y: 1 };
    const [prvni, druhy] = await Promise.all([
      nactiTrasu(prisma, start, cil), nactiTrasu(prisma, start, cil),
    ]);
    expect(prvni).toEqual(druhy);
    expect(await prisma.cesta.count()).toBe(1);
    await nactiTrasu(prisma, cil, start);
    expect(await prisma.cesta.count()).toBe(2);
  });

  it('podpora po ztrátě nosičů nechá přebytečný náklad v hostitelském městě', async () => {
    const host = await zalozMesto(200, { user: 2, x: 1 });
    const podpora = await prisma.podpory.create({ data: radek<podpory>('podpory', {
      mesto: MESTO, kde: host.id, j3: 1, surovina1: 20, surovina2: 20, surovina3: 5,
    }) });

    expect(await stahniPodporu(prisma, HRAC, MESTO, podpora.id)).toEqual({ success: true });

    expect(await prisma.akce.findFirstOrThrow()).toMatchObject({ j3: 1, surovina1: 20, surovina2: 10, surovina3: 0 });
    expect(await mestoPo(host.id)).toMatchObject({
      surovina1: host.surovina1, surovina2: host.surovina2 + 10, surovina3: host.surovina3 + 5,
    });
  });

  it('útok započítá posádku i podporu, uloží jedno společné hlášení a dopraví kořist až s přeživšími', async () => {
    const cil = await zalozMesto(200, { user: 2, x: 1, j1: 1, surovina1: 200, surovina2: 70 });
    await prisma.podpory.create({ data: radek<podpory>('podpory', {
      mesto: 201, kde: cil.id, j1: 1, j2: 1, surovina2: 5,
    }) });
    await prisma.mesto.update({ where: { id: MESTO }, data: { j3: 10 } });
    const jednotky = [0, 0, 10, 0, 0, 0, 0, 0];
    expect(await posliVypravu(prisma, cil.user, MESTO, cil.id, jednotky, BEZ_NAKLADU, TYP_POHYBU.Utok))
      .toMatchObject({ success: false });
    expect(await posliVypravu(prisma, HRAC, MESTO, cil.id, jednotky, BEZ_NAKLADU, TYP_POHYBU.Utok))
      .toEqual({ success: true });
    const tam = await prisma.akce.findFirstOrThrow();
    expect(await prisma.pohyb.count({ where: { akce: tam.id } })).toBeGreaterThan(0);
    expect(await zpracujAkce(prisma, tam.dokonceni - 1)).toBe(0);

    const nahoda = vi.spyOn(Math, 'random').mockReturnValue(0.37);
    try {
      const soubezne = await Promise.all([
        zpracujAkce(prisma, tam.dokonceni), zpracujAkce(prisma, tam.dokonceni),
      ]);
      expect(soubezne.sort()).toEqual([0, 1]);
    } finally {
      nahoda.mockRestore();
    }

    expect(await prisma.bitevni_hlaseni.findMany()).toMatchObject([{
      akce: tam.id, utocnik: HRAC, obrance: cil.user, vitez: 1, ztraty_utocnika: { j3: 2 },
      ztraty_obrance: { j1: 2, j2: 1 }, korist: [200, 40, 0, 0],
    }]);
    expect(await mestoPo(cil.id)).toMatchObject({ j1: 0, surovina1: 0, surovina2: 35 });
    expect(await prisma.podpory.count()).toBe(0);
    expect(await prisma.pohyb.count({ where: { akce: tam.id } })).toBe(0);
    expect(await mestoPo()).toMatchObject({ j3: 0, surovina1: 1000 });

    const zpet = await prisma.akce.findFirstOrThrow();
    expect(zpet).toMatchObject({ mesto: MESTO, cil: MESTO, odkud: cil.id, typ_jednotky: 2, j3: 8, surovina1: 200 });
    const predNavratem = stavSurovin(await mestoPo(), zpet.dokonceni);
    expect(await zpracujAkce(prisma, zpet.dokonceni)).toBe(1);
    expect(await mestoPo()).toMatchObject({ j3: 8, surovina1: predNavratem[0] + 200, surovina2: predNavratem[1] + 40 });
    expect(await zpracujAkce(prisma, zpet.dokonceni)).toBe(0);
    expect(await prisma.bitevni_hlaseni.count()).toBe(1);
    expect(await prisma.pohyb.count()).toBe(0);
  });

  it('prohraný útok zanechá přeživší podporu i její náklad a nic neodveze', async () => {
    const cil = await zalozMesto(200, { user: 2, x: 1 });
    const podpora = await prisma.podpory.create({ data: radek<podpory>('podpory', {
      mesto: 201, kde: cil.id, j1: 2, surovina2: 5,
    }) });
    await zalozAkci({ typ: 6, typ_jednotky: 0, cil: cil.id, j3: 1, cas: NOW - 10, dokonceni: NOW });
    const nahoda = vi.spyOn(Math, 'random').mockReturnValue(0.37);
    try {
      expect(await zpracujAkce(prisma, NOW)).toBe(1);
    } finally {
      nahoda.mockRestore();
    }

    expect(await prisma.podpory.findUniqueOrThrow({ where: { id: podpora.id } }))
      .toMatchObject({ j1: 1, surovina2: 5 });
    expect(await mestoPo(cil.id)).toMatchObject({ surovina1: cil.surovina1, surovina2: cil.surovina2 });
    expect(await prisma.bitevni_hlaseni.findFirstOrThrow()).toMatchObject({
      vitez: 2, ztraty_utocnika: { j3: 1 }, ztraty_obrance: { j1: 1 }, korist: [0, 0, 0, 0],
    });
    expect(await prisma.akce.count()).toBe(0);
  });

  it('akce v budoucnu nechá být a splatné provede podle času', async () => {
    await zalozAkci({ typ: 1, budova: 3, cas: NOW + 10 });
    await zalozAkci({ typ: 1, budova: 2, cas: NOW - 5 });
    await zalozAkci({ typ: 1, budova: 1, cas: NOW - 10 });

    expect(await zpracujAkce(prisma, NOW)).toBe(2);

    const m = await mestoPo();
    expect([m.b1, m.b2, m.b3]).toEqual([1, 1, 0]);
    // Poslední zpracovaná (b2) dopočítala suroviny ke svému času.
    expect(m.suroviny_time).toBe(NOW - 5);
  });

  it('vadnou akci zahodí a frontu neucpe', async () => {
    await zalozAkci({ typ: 99, cas: NOW - 10 });
    await zalozAkci({ typ: 2, budova: 1, cas: NOW - 5 });

    expect(await zpracujAkce(prisma, NOW)).toBe(1);

    expect((await hracPo()).v1).toBe(1);
    expect(await prisma.akce.count()).toBe(0);
  });

  it('akci s neplatným id budovy zahodí', async () => {
    await zalozAkci({ typ: 1, budova: 999, cas: NOW - 10 });

    expect(await zpracujAkce(prisma, NOW)).toBe(0);

    expect(await prisma.akce.count()).toBe(0);
  });

  it('při přechodné chybě akci nezahodí a nechá ji dalšímu průchodu', async () => {
    await zalozAkci({ typ: 1, budova: 2, cas: NOW - 10 });
    const padajici = prisma.$extends({
      query: {
        mesto: {
          update: () => Promise.reject(new Error('spojení spadlo')),
        },
      },
    }) as unknown as PrismaClient;

    await expect(zpracujAkce(padajici, NOW)).rejects.toThrow('spojení spadlo');

    expect(await prisma.akce.count()).toBe(1);
    expect(await zpracujAkce(prisma, NOW)).toBe(1);
    expect((await mestoPo()).b2).toBe(1);
  });

  describe('souběh dvou workerů', () => {
    let druhy: PrismaClient;
    beforeAll(() => {
      druhy = new PrismaClient({ datasourceUrl: url });
    });
    afterAll(() => druhy.$disconnect());

    it('stejnou akci provede jen jeden', async () => {
      await zalozAkci({ typ: 2, budova: 4, cas: NOW - 10 });

      const pocty = await Promise.all([zpracujAkce(prisma, NOW), zpracujAkce(druhy, NOW)]);

      expect(pocty[0] + pocty[1]).toBe(1);
      expect((await hracPo()).v4).toBe(1);
    });

    it('souběžný worker nepředběhne rozpracovanou dávku ani v druhé budově', async () => {
      const prvni = await zalozAkci({
        typ: 5, budova: 1, obchodniku: 3, surovina1: 2, delka: 10, cas: NOW - 20, dokonceni: NOW - 10,
      });
      await zalozAkci({ typ: 4, budova: 2, obchodniku: 5, cas: NOW - 5 });

      await prisma.$transaction(async tx => {
        // Engine maže akci před dokončením. Druhý worker ji pořád musí vidět jako předchůdce.
        await tx.akce.delete({ where: { id: prvni.id } });
        expect(await zpracujAkce(druhy, NOW)).toBe(0);
        await tx.akce.create({ data: prvni });
      });

      expect(await zpracujAkce(druhy, NOW)).toBe(3);
      expect(await mestoPo()).toMatchObject({ j3: 2, v5: 1, surovina4_produkce: produkce(4, 0) - 2 });
      expect(await prisma.akce.count()).toBe(0);
    });

    it('frontu nad sdílenými městy si rozeberou a každou akci provedou právě jednou', async () => {
      const mesta = [MESTO, 101, 102];
      await zalozMesto(101);
      await zalozMesto(102);
      const AKCI_NA_MESTO = 10;
      await prisma.akce.createMany({
        data: mesta.flatMap((mesto) =>
          Array.from({ length: AKCI_NA_MESTO }, (_, i) =>
            radek<akce>('akce', { typ: 1, budova: 5, mesto, cil: mesto, user: HRAC, cas: NOW - 100 + i }),
          ),
        ),
      });

      const pocty = await Promise.all([zpracujAkce(prisma, NOW), zpracujAkce(druhy, NOW)]);

      expect(pocty[0] + pocty[1]).toBe(mesta.length * AKCI_NA_MESTO);
      const vysledek = await prisma.mesto.findMany({ select: { b5: true }, orderBy: { id: 'asc' } });
      expect(vysledek).toEqual(mesta.map(() => ({ b5: AKCI_NA_MESTO })));
      expect(await prisma.akce.count()).toBe(0);
    }, 30_000);
  });
});

describe('hladomor', () => {
  /** Město, kterému za 100 s produkce -3600/h chybí 100 jídla — jeden pěšák (100 jídla) to pokryje. */
  const hladove = { surovina4: 0, surovina4_produkce: -3600, suroviny_time: NOW - 100, sklad: 1000 };

  it('padne posádka a vrátí jídlo, za které byla vycvičena', async () => {
    await prisma.mesto.update({ where: { id: MESTO }, data: { ...hladove, j1: 10 } });

    await dohonStav(prisma, NOW);

    const m = await mestoPo();
    expect(m.j1).toBe(10 - Math.ceil(100 / HODNOTY.jednotky[1].surovina4));
    expect(m.surovina4).toBe(-100 + HODNOTY.jednotky[1].surovina4);
    expect(m.suroviny_time).toBe(NOW);
  });

  it('nejdřív hladoví cizí podpora; prázdná zanikne a náklad nechá městu', async () => {
    await prisma.mesto.update({ where: { id: MESTO }, data: { ...hladove, j1: 10 } });
    await prisma.podpory.create({ data: radek<podpory>('podpory', { mesto: 300, kde: MESTO, j1: 1, surovina1: 50 }) });

    await dohonStav(prisma, NOW);

    expect(await prisma.podpory.count()).toBe(0);
    expect(await mestoPo()).toMatchObject({ j1: 10, surovina1: 1000 + 50 });
  });

  it('město s jídlem nechá být', async () => {
    await prisma.mesto.update({ where: { id: MESTO }, data: { ...hladove, surovina4: 500, j1: 10 } });

    await dohonStav(prisma, NOW);

    expect((await mestoPo()).j1).toBe(10);
  });
});

describe('zpracujUlohy', () => {
  it('statistika přepočítá hráče a státy a zruší státy bez členů', async () => {
    await prisma.stat.createMany({ data: [{ id: 1, jmeno: 'a', clenu: 0, pop: 0, poradi: 0 }, { id: 2, jmeno: 'prazdny', clenu: 0, pop: 0, poradi: 0 }] });
    await prisma.users.update({ where: { id: HRAC }, data: { stat: 1 } });
    await prisma.users.create({ data: radek<users>('users', { id: 2, jmeno: 'druhy', stat: 1 }) });
    await prisma.mesto.update({ where: { id: MESTO }, data: { populace: 30 } });
    await zalozMesto(101, { populace: 20 });
    await zalozMesto(200, { user: 2, populace: 80 });
    await prisma.tasks.createMany({ data: [{ pro: 1, typ: ULOHA.Statistika, x: 0, y: 0 }, { pro: 1, typ: ULOHA.Statistika, x: 0, y: 0 }] });

    await zpracujUlohy(prisma);

    const hraci = await prisma.users.findMany({ select: { pop: true, mest: true, poradi: true }, orderBy: { id: 'asc' } });
    expect(hraci).toEqual([{ pop: 50, mest: 2, poradi: 2 }, { pop: 80, mest: 1, poradi: 1 }]);
    expect(await prisma.stat.findMany()).toMatchObject([{ id: 1, pop: 130, mest: 3, clenu: 2, poradi: 1 }]);
    expect(await prisma.tasks.count()).toBe(0);
  });

  it('mapa přepočítá příslušnost polí ke státům, blok mapy zvedne verzi', async () => {
    await prisma.mesto.update({ where: { id: MESTO }, data: { x: 10, y: 10, stat: 7, populace: 100 } });
    const souradnice = [[10, 10], [11, 10], [14, 10], [30, 30]] as const;
    await prisma.mapa.createMany({ data: souradnice.map(([x, y]) => radek<mapa>('mapa', { x, y })) });
    await prisma.mapa_bloky.create({ data: { x: 1, y: 1, verze: 3 } });
    await prisma.tasks.createMany({ data: [{ pro: 1, typ: ULOHA.Mapa, x: 0, y: 0 }, { pro: 1, typ: ULOHA.MapaBlok, x: 1, y: 1 }] });

    await zpracujUlohy(prisma);

    const ocekavana = spocitejMapuStatu([{ x: 10, y: 10, stat: 7, populace: 100 }]);
    const pole = await prisma.mapa.findMany({ select: { x: true, y: true, stat: true, hranice: true, dom: true }, orderBy: { id: 'asc' } });
    expect(pole).toEqual(souradnice.map(([x, y]) => ({ x, y, ...ocekavana.pole(x, y) })));
    expect(pole[0].stat).toBe(7);
    expect(pole[3].stat).toBe(0);
    expect((await prisma.mapa_bloky.findFirstOrThrow()).verze).toBe(4);
    expect(await prisma.tasks.count()).toBe(0);
  });
});
