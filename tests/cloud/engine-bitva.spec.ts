import { expect, test, type Page } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import { createHash } from 'node:crypto';
import { nazevJednotky, LANG } from '../../src/lib/game/lang';
import { sousedniVolnaPole, unikat } from './helpers';

const prisma = new PrismaClient({
    datasources: { db: { url: process.env.DATABASE_URL ?? 'mysql://root:armygame@db:3306/armygame' } },
});
const heslo = 'heslo12345';
const ted = () => Math.floor(Date.now() / 1000);

// Sousední pole testu jsou samostatná data. Útok i návrat odbaví běžící worker.
async function zalozHrace(x: number, y: number, j3: number, surovina1: number) {
    const jmeno = unikat('qb');
    return prisma.$transaction(async tx => {
        const pole = await tx.mapa.findFirstOrThrow({ where: { x, y, typ: 0 } });
        await tx.mapa.update({ where: { id: pole.id }, data: { typ: 1 } });
        await tx.mapa_bloky.updateMany({ where: { x: pole.blokx, y: pole.bloky }, data: { verze: { increment: 1 } } });
        const user = await tx.users.create({
            data: {
                jmeno, heslo: createHash('md5').update(heslo).digest('hex'), email: `${jmeno}@qa.cz`,
                mesto: pole.id, pop: 0, mest: 1, poradi: 0, zprava: 0, stat: 0, statjmeno: '', sp_all: 0, penize: 0,
                v1: 0, v2: 0, v3: 0, v4: 0, v5: 0, banka: 0,
            },
        });
        return tx.mesto.create({
            data: {
                id: pole.id, x, y, typ: 1, user: user.id, userjmeno: jmeno, jmeno: `M${jmeno}`, stat: 0, statjmeno: '', smrt: 0,
                surovina1, surovina2: 500, surovina3: 500, surovina4: 500, suroviny_time: ted(),
                surovina1_produkce: 20, surovina2_produkce: 20, surovina3_produkce: 20, surovina4_produkce: 20,
                sklad: 1000, populace: 0,
                b1: 0, b2: 0, b3: 0, b4: 0, b5: 0, b6: 0, b7: 0, b8: 0, b9: 0, b10: 0, b11: 0,
                v1: 0, v2: 0, v3: 0, v4: 0, v5: 0, v6: 0, v7: 0, v8: 0,
                j1: 0, j2: 0, j3, j4: 0, j5: 0, j6: 0, j7: 0, j8: 0,
            },
        });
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
}

async function bezPreteceni(page: Page, selector: string) {
    const pretekani = await page.locator(selector).evaluate(el => {
        const vw = document.documentElement.clientWidth;
        const bounds = el.getBoundingClientRect();
        return Math.max(el.scrollWidth - el.clientWidth, bounds.right - vw, -bounds.left);
    });
    expect(pretekani).toBeLessThanOrEqual(2);
}

for (const mobil of [false, true]) {
    test(`útok, obě hlášení a návrat kořisti (${mobil ? 'mobil 390×844' : 'desktop'})`, async ({ browser, baseURL }, testInfo) => {
        const mobilniVolby = mobil ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } : {};
        const kontexty = await Promise.all([browser.newContext({ baseURL, ...mobilniVolby }), browser.newContext({ baseURL, ...mobilniVolby })]);
        const [utok, obrana] = await Promise.all(kontexty.map(k => k.newPage()));
        const mesta: Awaited<ReturnType<typeof zalozHrace>>[] = [];

        try {
            const [prvni, druhe] = await sousedniVolnaPole(prisma);
            const utocnik = await zalozHrace(prvni.x, prvni.y, 10, 30);
            mesta.push(utocnik);
            const obrance = await zalozHrace(druhe.x, druhe.y, 3, 500);
            mesta.push(obrance);
            await Promise.all([prihlas(utok, utocnik.userjmeno), prihlas(obrana, obrance.userjmeno)]);
            await utok.goto('/game/mapa');
            if (mobil) expect(await utok.evaluate(() => matchMedia('(pointer:coarse)').matches)).toBe(true);
            const mesto = utok.getByRole('button', { name: obrance.jmeno, exact: true });
            if (mobil) await mesto.tap();
            else await mesto.click();
            const dialog = utok.getByRole('dialog');
            const poslat = dialog.getByRole('button', { name: 'Poslat jednotky' });
            if (mobil) await poslat.tap();
            else await poslat.click();
            await dialog.getByLabel('Typ výpravy').selectOption({ label: 'Útok' });
            await dialog.getByLabel(`${nazevJednotky(3)} (10)`, { exact: true }).fill('10');
            if (mobil) await bezPreteceni(utok, 'dialog');
            const odeslat = dialog.getByRole('button', { name: 'Odeslat útok' });
            if (mobil) await odeslat.tap();
            else await odeslat.click();
            await expect(dialog.getByRole('status')).toHaveText('Jednotky byly odeslány.');
            const akce = await prisma.akce.findFirstOrThrow({ where: { typ: 6, typ_jednotky: 0, mesto: utocnik.id, cil: obrance.id } });
            expect(akce.j3).toBe(10);
            expect((await prisma.mesto.findUniqueOrThrow({ where: { id: utocnik.id } })).j3).toBe(0);
            const prijde = ted() + 1;
            await prisma.akce.update({ where: { id: akce.id }, data: { cas: prijde, dokonceni: prijde } });

            await expect.poll(() => prisma.bitevni_hlaseni.count({ where: { akce: akce.id } }), { timeout: 20_000 }).toBe(1);
            const hlaseni = await prisma.bitevni_hlaseni.findUniqueOrThrow({ where: { akce: akce.id } });
            const ztratyU = (hlaseni.ztraty_utocnika as { j3: number }).j3;
            const ztratyO = (hlaseni.ztraty_obrance as { j3: number }).j3;
            const prezili = 10 - ztratyU;
            const korist = (hlaseni.korist as number[])[0];
            expect(ztratyU).toBeGreaterThan(0);
            expect(ztratyO).toBe(3);
            expect(korist).toBe(prezili * 30);
            const navrat = await prisma.akce.findFirstOrThrow({ where: { typ: 6, typ_jednotky: 2, mesto: utocnik.id } });
            expect(navrat).toMatchObject({ cil: utocnik.id, j3: prezili, surovina1: korist });
            const obrancePo = await prisma.mesto.findUniqueOrThrow({ where: { id: obrance.id } });
            expect(obrancePo.j3).toBe(0);
            expect(obrancePo.surovina1).toBe(500 - korist);

            for (const [page, role] of [[utok, 'Tvůj útok'], [obrana, 'Obrana města']] as const) {
                await page.goto('/game/hlaseni');
                await expect(page.getByRole('heading', { name: 'Bitevní hlášení', level: 1 })).toBeVisible();
                const report = page.getByRole('article').filter({ has: page.getByRole('heading', { name: `${utocnik.jmeno} → ${obrance.jmeno}` }) });
                await expect(report).toContainText(role);
                await expect(report).toContainText('Vítězství útočníka');
                const ztraty = (titulek: string) => report.getByRole('heading', { name: titulek }).locator('xpath=following-sibling::*[1]');
                await expect(ztraty('Ztráty útočníka')).toHaveText(`${nazevJednotky(3)} ${ztratyU}`);
                await expect(ztraty('Ztráty obránce')).toHaveText(`${nazevJednotky(3)} ${ztratyO}`);
                await expect(report.getByText(`${LANG[121]} ${korist}`, { exact: true })).toBeVisible();
                if (mobil) await bezPreteceni(page, '#obsah article');
            }
            if (mobil) await obrana.screenshot({ path: testInfo.outputPath('bitevni-hlaseni-mobil.png') });

            const predNavratem = await prisma.mesto.findUniqueOrThrow({ where: { id: utocnik.id } });
            expect(predNavratem.j3).toBe(0);
            const dorazi = ted() + 1;
            await prisma.akce.update({ where: { id: navrat.id }, data: { cas: dorazi, dokonceni: dorazi } });
            await expect.poll(() => prisma.akce.count({ where: { id: navrat.id } }), { timeout: 20_000 }).toBe(0);
            const doma = await prisma.mesto.findUniqueOrThrow({ where: { id: utocnik.id } });
            expect(doma).toMatchObject({ j3: prezili, surovina1: predNavratem.surovina1 + korist });
        } finally {
            await Promise.all(kontexty.map(k => k.close()));
            const ids = mesta.map(m => m.id);
            const users = mesta.map(m => m.user);
            await prisma.bitevni_hlaseni.deleteMany({ where: { utocnik: { in: users } } });
            const akce = await prisma.akce.findMany({ where: { mesto: { in: ids } }, select: { id: true } });
            await prisma.pohyb.deleteMany({ where: { akce: { in: akce.map(a => a.id) } } });
            await prisma.akce.deleteMany({ where: { id: { in: akce.map(a => a.id) } } });
            await prisma.mesto.deleteMany({ where: { id: { in: ids } } });
            await prisma.mapa.updateMany({ where: { id: { in: ids } }, data: { typ: 0 } });
            for (const mesto of mesta) {
                await prisma.mapa_bloky.updateMany({ where: { x: Math.floor(mesto.x / 10), y: Math.floor(mesto.y / 10) }, data: { verze: { increment: 1 } } });
            }
            await prisma.users.deleteMany({ where: { id: { in: users } } });
            const [utocnik, obrance] = mesta;
            if (utocnik && obrance) {
                await prisma.cesta.deleteMany({
                    where: { start_x: utocnik.x, start_y: utocnik.y, target_x: obrance.x, target_y: obrance.y },
                });
            }
        }
    });
}

test.afterAll(() => prisma.$disconnect());
