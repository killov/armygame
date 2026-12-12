import { expect, test, type Page } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import { createHash } from 'node:crypto';
import { LANG } from '../../src/lib/game/lang';
import { tileBlock, type MapBlock } from '../../src/lib/game/mapBlocks';
import { noveMestoData } from '../../src/lib/game/vytvorMesto';
import { naplanujUlohu, ULOHA } from '../../src/services/engine/ulohy';
import { sousedniVolnaPole, unikat } from './helpers';

const prisma = new PrismaClient({
    datasources: { db: { url: process.env.DATABASE_URL ?? 'mysql://root:armygame@db:3306/armygame' } },
});
const heslo = 'heslo12345';

function zalozHrace(x: number, y: number) {
    const jmeno = unikat('qs');
    return prisma.$transaction(async tx => {
        const pole = await tx.mapa.findFirstOrThrow({ where: { x, y, typ: 0 } });
        const hrac = await tx.users.create({
            data: {
                jmeno, heslo: createHash('md5').update(heslo).digest('hex'), email: `${jmeno}@qa.cz`,
                mesto: pole.id, pop: 2, mest: 1, poradi: 0, zprava: 0, stat: 0, statjmeno: '', sp_all: 0,
                penize: 0, v1: 0, v2: 0, v3: 0, v4: 0, v5: 0, banka: 0,
            },
        });
        const mesto = await tx.mesto.create({
            data: noveMestoData({
                poleId: pole.id, x, y, jmeno: `M${jmeno}`, userId: hrac.id,
                userjmeno: jmeno, now: Math.floor(Date.now() / 1000),
            }),
        });
        await tx.mapa.update({ where: { id: pole.id }, data: { typ: 1 } });
        return mesto;
    });
}

async function prihlas(page: Page, jmeno: string) {
    await page.addInitScript(() => localStorage.setItem('armygame.mapMode', '2d'));
    await page.goto('/');
    const login = page.locator('form').filter({ has: page.locator('input[name=heslo]') });
    await login.locator('input[name=jmeno]').fill(jmeno);
    await login.locator('input[name=heslo]').fill(heslo);
    await login.locator('input[type=submit]').click();
    await page.waitForURL('**/game');
    await page.getByRole('link', { name: 'Stát', exact: true }).click();
    await expect(page.getByRole('heading', { name: LANG[89], exact: true })).toBeVisible();
}

function klik(page: Page, name: string, mobil: boolean) {
    const tlacitko = page.getByRole('button', { name, exact: true });
    return mobil ? tlacitko.tap() : tlacitko.click();
}

async function zkontrolujRozlozeni(page: Page) {
    expect(await page.evaluate(() => matchMedia('(pointer:coarse)').matches)).toBe(true);
    const preteceni = await page.locator('#obsah').evaluate(el =>
        Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, el.scrollWidth - el.clientWidth),
    );
    expect(preteceni).toBeLessThanOrEqual(2);
}

async function stavMapy(page: Page, x: number, y: number) {
    return page.evaluate(async ({ blok, x, y }) => {
        const odpoved = await fetch('/api/mapa/bloky', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify([{ ...blok, version: null }]),
        });
        if (!odpoved.ok) throw new Error(`Mapa HTTP ${odpoved.status}`);
        const [mapa]: MapBlock[] = await odpoved.json();
        const stat = mapa.tiles.find(pole => pole.x === x && pole.y === y)?.stat;
        return {
            stat,
            hranice: mapa.tiles.some(pole => pole.stat === stat && pole.hranice > 0),
        };
    }, { blok: tileBlock(x, y), x, y });
}

for (const mobil of [false, true]) {
    test(`stát, pozvánka a změny mapy (${mobil ? 'mobil 390×844' : 'desktop'})`, async ({ browser, baseURL }, testInfo) => {
        const opts = mobil ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } : {};
        const kontexty = await Promise.all([browser.newContext({ baseURL, ...opts }), browser.newContext({ baseURL, ...opts })]);
        const [spravce, clen] = await Promise.all(kontexty.map(k => k.newPage()));
        const mesta: Awaited<ReturnType<typeof zalozHrace>>[] = [];
        const jmenoStatu = unikat('Stat');
        try {
            const [{ x, y }, soused] = await sousedniVolnaPole(prisma);
            const zakladatel = await zalozHrace(x, y);
            mesta.push(zakladatel);
            const pozvany = await zalozHrace(soused.x, soused.y);
            mesta.push(pozvany);
            await Promise.all([prihlas(spravce, zakladatel.userjmeno), prihlas(clen, pozvany.userjmeno)]);

            await spravce.getByLabel('Název státu').fill(jmenoStatu);
            await klik(spravce, LANG[90], mobil);
            await expect(spravce.getByRole('row', { name: new RegExp(`${zakladatel.userjmeno} Správce`) })).toBeVisible();
            const statId = (await prisma.stat.findFirstOrThrow({ where: { jmeno: jmenoStatu } })).id;
            await expect.poll(() => stavMapy(spravce, x, y), { timeout: 20_000 }).toEqual({ stat: statId, hranice: true });
            await expect.poll(async () => (await stavMapy(clen, x + 1, y)).stat).toBe(0);
            if (mobil) await zkontrolujRozlozeni(spravce);

            const pozvi = async () => {
                await spravce.getByLabel('Jméno hráče').fill(pozvany.userjmeno);
                await klik(spravce, LANG[95], mobil);
                await expect(spravce.getByText(pozvany.userjmeno, { exact: true })).toBeVisible();
            };
            await pozvi();
            await spravce.getByLabel('Jméno hráče').fill(pozvany.userjmeno);
            await klik(spravce, LANG[95], mobil);
            await expect(spravce.locator('#obsah').getByRole('alert')).toHaveText(LANG[98]);
            await klik(spravce, 'Zrušit pozvánku', mobil);
            await expect(spravce.getByText(pozvany.userjmeno, { exact: true })).toHaveCount(0);

            await pozvi();
            await clen.reload();
            await expect(clen.getByRole('link', { name: jmenoStatu })).toBeVisible();
            await klik(clen, 'Odmítnout', mobil);
            await expect(clen.getByRole('link', { name: jmenoStatu })).toHaveCount(0);
            await spravce.reload();
            await expect(spravce.getByText(pozvany.userjmeno, { exact: true })).toHaveCount(0);

            await pozvi();
            await clen.reload();
            await expect(clen.getByRole('link', { name: jmenoStatu })).toBeVisible();
            if (mobil) await zkontrolujRozlozeni(clen);
            await klik(clen, LANG[103], mobil);
            await expect(clen.getByRole('row', { name: new RegExp(`${pozvany.userjmeno} Člen`) })).toBeVisible();
            await expect(clen.getByRole('button', { name: LANG[95] })).toHaveCount(0);
            if (mobil) {
                await zkontrolujRozlozeni(clen);
                await clen.screenshot({ path: testInfo.outputPath('stat-mobil.png'), scale: 'css' });
            }
            await expect.poll(() => stavMapy(clen, x + 1, y), { timeout: 20_000 }).toEqual({ stat: statId, hranice: true });

            await clen.goto('/game/mapa');
            const mapa = clen.getByTestId('mapa-pozadi');
            await expect(mapa).toHaveAttribute('data-mode', '2d');
            await expect(mapa.getByRole('button', { name: pozvany.jmeno, exact: true })).toBeVisible();
            await expect(mapa.getByText(jmenoStatu, { exact: true })).toBeVisible();
            await expect(mapa.locator('canvas')).toBeVisible();
            await clen.goto('/game/stat');

            await klik(clen, LANG[104], mobil);
            await expect(clen.getByRole('button', { name: LANG[90] })).toBeVisible();
            await expect.poll(async () => (await stavMapy(clen, x + 1, y)).stat, { timeout: 20_000 }).toBe(0);
            await spravce.reload();
            await expect(spravce.getByText(pozvany.userjmeno, { exact: true })).toHaveCount(0);
        } finally {
            await Promise.all(kontexty.map(k => k.close()));
            const ids = mesta.map(m => m.id);
            const users = mesta.map(m => m.user);
            await prisma.$transaction(async tx => {
                const staty = await tx.stat.findMany({ where: { jmeno: jmenoStatu }, select: { id: true } });
                await tx.stat_pozvanky.deleteMany({ where: { user: { in: users } } });
                await tx.mesto.deleteMany({ where: { id: { in: ids } } });
                await tx.mapa.updateMany({ where: { id: { in: ids } }, data: { typ: 0 } });
                await tx.users.deleteMany({ where: { id: { in: users } } });
                await tx.stat.deleteMany({ where: { id: { in: staty.map(stat => stat.id) } } });
                await naplanujUlohu(tx, ULOHA.Mapa);
                await naplanujUlohu(tx, ULOHA.Statistika);
            });
        }
    });
}

test.afterAll(() => prisma.$disconnect());
