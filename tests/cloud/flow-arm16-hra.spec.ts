import { PrismaClient } from '@prisma/client';
import { expect, test as base, type Page } from '@playwright/test';
import { LANG, nazevJednotky } from '../../src/lib/game/lang';
import { tileBlock } from '../../src/lib/game/mapBlocks';
import { TYP_OBCHODU } from '../../src/lib/game/obchod';
import { TYP_POHYBU } from '../../src/lib/armyData';
import { bumpMapBlocks } from '../../src/repositories/mapBlockVersions';
import { naplanujUlohu, ULOHA } from '../../src/services/engine/ulohy';
import { vTransakci } from '../../src/services/engine/transakce';
import { registruj, unikat, zalozMesto } from './helpers';

const prisma = new PrismaClient();
const jednotka = nazevJednotky(1);
const UKLID_TIMEOUT_MS = 120_000;

async function dokonciAkci(user: number, typ: number) {
    const { id } = await prisma.akce.findFirstOrThrow({ where: { user, typ } });
    // Zkrať herní čekání, samotný účinek musí provést běžící worker.
    const ted = Math.floor(Date.now() / 1000);
    await prisma.akce.update({ where: { id }, data: { cas: ted, dokonceni: ted } });
    await expect.poll(() => prisma.akce.count({ where: { id } }), { timeout: 20_000 }).toBe(0);
}

async function uklid(hraci: string[], stat: string) {
    await vTransakci(prisma, async tx => {
        // Worker drží zámek fronty během přepočtu mapy. Počkej na něj před zápisy do herních tabulek.
        await naplanujUlohu(tx, ULOHA.Mapa);
        await naplanujUlohu(tx, ULOHA.Statistika);
        const users = await tx.users.findMany({ where: { jmeno: { in: hraci } }, select: { id: true } });
        const user = { in: users.map(u => u.id) };
        const mesta = await tx.mesto.findMany({ where: { user }, select: { id: true, x: true, y: true } });
        const mestoId = { in: mesta.map(m => m.id) };
        const akce = await tx.akce.findMany({ where: { user }, select: { id: true } });
        await tx.pohyb.deleteMany({ where: { akce: { in: akce.map(a => a.id) } } });
        await tx.akce.deleteMany({ where: { user } });
        await tx.podpory.deleteMany({ where: { mesto: mestoId } });
        await tx.chat.deleteMany({ where: { OR: [{ u1: user }, { u2: user }] } });
        await tx.realtime_event.deleteMany({ where: { userId: user } });
        await tx.stat.deleteMany({ where: { jmeno: stat } });
        await tx.mesto.deleteMany({ where: { user } });
        await tx.mapa.updateMany({ where: { id: mestoId }, data: { typ: 0 } });
        await tx.users.deleteMany({ where: { id: user } });
        await bumpMapBlocks(tx, mesta.map(m => tileBlock(m.x, m.y)));
    }, { timeout: UKLID_TIMEOUT_MS });
}

const test = base.extend<{ partie: { hrac: string; soused: string; stat: string; prijemce: Page } }>({
    partie: [async ({ browser, baseURL, page }, provide) => {
        const hrac = unikat('qaA');
        const soused = unikat('qaB');
        const stat = unikat('Stat');
        const druhy = await browser.newContext({ baseURL });
        try {
            await provide({ hrac, soused, stat, prijemce: await druhy.newPage() });
        } finally {
            try {
                await Promise.all([page.close(), druhy.close()]);
            } finally {
                await uklid([hrac, soused], stat);
            }
        }
    }, { timeout: UKLID_TIMEOUT_MS + 10_000 }],
});

test.afterAll(() => prisma.$disconnect());

test('nový hráč postaví tržiště, dokončí výzkum a výcvik, obchoduje, pošle podporu, založí stát a napíše hráči', async ({ page, partie }) => {
    const { hrac, soused, stat, prijemce } = partie;
    for (const karta of [page, prijemce]) {
        await karta.addInitScript(() => localStorage.setItem('armygame.mapMode', '2d'));
    }
    const [vlastni, cil] = await test.step('Registrace a založení dvou měst', async () => {
        await registruj(page, hrac);
        await zalozMesto(page, `M ${hrac}`, '0');
        await registruj(prijemce, soused);
        await zalozMesto(prijemce, `M ${soused}`, '0');
        return Promise.all([
            prisma.mesto.findFirstOrThrow({ where: { userjmeno: hrac } }),
            prisma.mesto.findFirstOrThrow({ where: { userjmeno: soused } }),
        ]);
    });

    await test.step('Stavba tržiště a dokončení stavby workerem', async () => {
        await page.goto('/game/mesto');
        const trziste = page.getByRole('row').filter({
            has: page.getByRole('link', { name: 'Tržiště', exact: true }),
        });
        await trziste.getByRole('button', { name: 'Vylepšit na 1', exact: true }).click();
        await expect(page.getByText('Tržiště → level 1', { exact: false })).toBeVisible();
        await dokonciAkci(vlastni.user, 1);
        await page.goto('/game/budovy/9');
        await expect(page.getByText('Úroveň 1 / 10', { exact: true })).toBeVisible();
    });

    // Delší předpoklady partie nastav jednou; zkoumané úrovně a jednotky stále začínají na nule.
    await prisma.mesto.update({ where: { id: vlastni.id }, data: { b1: 3, b7: 1, b10: 1 } });
    await prisma.users.update({ where: { id: vlastni.user }, data: { penize: 500 } });

    await test.step('Výzkum taktiky a výzkum a výcvik pěchoty', async () => {
        await page.goto('/game/vyzkum');
        await page.getByRole('button', { name: 'Zkoumat Taktika', exact: true }).click();
        await expect(page.getByText('Probíhá výzkum · Taktika', { exact: false })).toBeVisible();
        await dokonciAkci(vlastni.user, 2);
        await page.reload();
        const taktika = page.getByRole('heading', { name: 'Taktika', exact: true }).locator('..');
        await expect(taktika.getByText('Úroveň 1 / 10', { exact: true })).toBeVisible();

        await page.goto('/game/budovy/10');
        const vycvik = page.getByRole('heading', { name: jednotka, exact: true }).locator('..');
        await vycvik.getByRole('button', { name: 'Vyzkoumat', exact: true }).click();
        await expect(vycvik.getByText('Výzkum ve frontě')).toBeVisible();
        await dokonciAkci(vlastni.user, 4);
        await page.reload();
        await vycvik.getByRole('button', { name: 'Vycvičit', exact: true }).click();
        await expect(page.getByText('zbývá 1 ks', { exact: false })).toBeVisible();
        await dokonciAkci(vlastni.user, 5);
        await page.reload();
        await expect(vycvik.getByText('Doma 1', { exact: true })).toBeVisible();
    });

    await test.step('Prodej stavebního materiálu a příjem peněz', async () => {
        await page.goto('/game/budovy/9');
        await page.getByRole('spinbutton', { name: 'Stavební materiál' }).fill('100');
        await page.getByRole('button', { name: 'Prodat', exact: true }).click();
        await expect(page.getByRole('status').filter({ hasText: 'Prodej byl zařazen' })).toBeVisible();
        await dokonciAkci(vlastni.user, TYP_OBCHODU);
        await page.reload();
        await expect(page.getByText('Žádné probíhající transporty')).toBeVisible();
        expect((await prisma.users.findUniqueOrThrow({ where: { id: vlastni.user } })).penize).toBe(480);
    });

    await test.step('Odeslání vycvičené jednotky z mapy', async () => {
        await page.goto(`/game/mapa?x=${cil.x}&y=${cil.y}`);
        await page.getByRole('button', { name: cil.jmeno, exact: true }).click();
        const dialog = page.getByRole('dialog', { name: cil.jmeno });
        await dialog.getByRole('button', { name: 'Poslat jednotky' }).click();
        await dialog.getByRole('spinbutton', { name: `${jednotka} (1)`, exact: true }).fill('1');
        await dialog.getByRole('button', { name: 'Odeslat podporu' }).click();
        await expect(dialog.getByRole('status')).toHaveText('Podpora byla odeslána.');
        const vyprava = await prisma.akce.findFirstOrThrow({
            where: { mesto: vlastni.id, cil: cil.id, typ: 6, typ_jednotky: TYP_POHYBU.Podpora },
        });
        expect(vyprava.j1).toBe(1);
    });

    await test.step('Založení státu', async () => {
        await page.goto('/game/stat');
        await page.getByLabel('Název státu').fill(stat);
        await page.getByRole('button', { name: LANG[90], exact: true }).click();
        await expect(page.getByRole('heading', { name: `Stát ${stat}`, exact: true })).toBeVisible();
        await expect(page.getByRole('row', { name: `${hrac} Správce` })).toBeVisible();
    });

    await test.step('Doručení zprávy druhému hráči bez obnovení stránky', async () => {
        await page.getByRole('button', { name: 'Chat', exact: true }).click();
        await page.getByRole('textbox', { name: 'Hráč', exact: true }).fill(soused);
        await page.getByRole('button', { name: 'Hledat' }).click();
        await page.getByRole('button', { name: soused, exact: true }).click();
        const zprava = `Pozdrav ze státu ${stat}`;
        const konverzace = page.getByRole('region', { name: `Konverzace s hráčem ${soused}` });
        await konverzace.getByRole('textbox', { name: 'Zpráva' }).fill(zprava);
        await konverzace.getByRole('button', { name: 'Odeslat' }).click();
        await expect(prijemce.getByRole('region', { name: `Konverzace s hráčem ${hrac}` }).getByText(zprava)).toBeVisible();
    });
});
