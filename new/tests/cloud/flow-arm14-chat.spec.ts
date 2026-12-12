import { expect, test, type Page } from '@playwright/test';
import { PrismaClient, type Prisma } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { tileBlock, type MapBlock } from '../../src/lib/game/mapBlocks';

const prisma = new PrismaClient({
    datasources: { db: { url: process.env.DATABASE_URL ?? 'mysql://root:armygame@db:3306/armygame' } },
});
const password = 'heslo12345';
const now = () => Math.floor(Date.now() / 1000);

async function createPlayer(tag: string, x: number) {
    const jmeno = 'qa14' + tag + randomBytes(3).toString('hex');
    const user = await prisma.users.create({
        data: {
            jmeno, email: jmeno + '@qa.cz', heslo: createHash('md5').update(password).digest('hex'),
            mesto: 0, pop: 0, mest: 0, poradi: 0, zprava: 0, stat: 0, statjmeno: '', sp_all: 0,
            penize: 0, v1: 0, v2: 0, v3: 0, v4: 0, v5: 0, banka: 0,
        },
    });
    const city = await prisma.mesto.create({
        data: {
            id: 700_000 + user.id, x, y: 3, typ: 1, user: user.id, userjmeno: jmeno, jmeno: 'M' + jmeno,
            stat: 0, statjmeno: '', smrt: 0, surovina1: 2000, surovina2: 2000, surovina3: 2000, surovina4: 2000,
            surovina1_produkce: 0, surovina2_produkce: 0, surovina3_produkce: 0, surovina4_produkce: 0,
            suroviny_time: now(), sklad: 2000, populace: 10,
            b1: 0, b2: 0, b3: 0, b4: 0, b5: 0, b6: 0, b7: 0, b8: 0, b9: 0, b10: 0, b11: 0,
            v1: 0, v2: 0, v3: 0, v4: 0, v5: 0, v6: 0, v7: 0, v8: 0,
            j1: 0, j2: 0, j3: 0, j4: 0, j5: 0, j6: 0, j7: 0, j8: 0,
        } satisfies Prisma.mestoUncheckedCreateInput,
    });
    return { user, city };
}

function conversation(page: Page, player: string) {
    return page.getByRole('region', { name: `Konverzace s hráčem ${player}` });
}

async function login(page: Page, name: string) {
    await page.goto('/');
    const form = page.locator('form').filter({ has: page.locator('input[name=heslo]') });
    await form.locator('input[name=jmeno]').fill(name);
    await form.locator('input[name=heslo]').fill(password);
    await form.locator('input[type=submit]').click();
    await page.waitForURL('**/game');
}

async function openChat(page: Page, peer: string) {
    await page.getByRole('button', { name: 'Chat', exact: true }).click();
    await page.getByRole('textbox', { name: 'Hráč' }).fill(peer);
    await page.getByRole('button', { name: 'Hledat' }).click();
    await page.getByRole('button', { name: peer, exact: true }).click();
}

async function send(page: Page, peer: string, text: string) {
    const chat = conversation(page, peer);
    await chat.getByRole('textbox', { name: 'Zpráva' }).fill(text);
    const sent = page.waitForResponse((response) =>
        new URL(response.url()).pathname.startsWith('/api/chat/') && response.request().method() === 'POST');
    await chat.getByRole('button', { name: 'Odeslat' }).click();
    expect((await sent).status()).toBe(201);
}

test.afterAll(() => prisma.$disconnect());

test('soukromý chat, realtime mapa a dokončená akce v oddělených relacích', async ({ browser, page: a }) => {
    const players: Awaited<ReturnType<typeof createPlayer>>[] = [];
    const mobile = await browser.newContext({
        baseURL: process.env.ARM14_PEER_BASE_URL ?? test.info().project.use.baseURL,
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
    });
    try {
        for (const [tag, x] of [['a', 2], ['b', 3], ['c', 4]] as const) players.push(await createPlayer(tag, x));
        const [{ user: sender, city }, { user: recipient }, { user: outsider }] = players;
        await mobile.addInitScript(() => localStorage.setItem('armygame.mapMode', '2d'));
        const b = await mobile.newPage();
        const c = await a.context().newPage();
        const messages = Array.from({ length: 22 }, (_, i) => ({
            u1: sender.id, u2: recipient.id, text: `Starší zpráva ${i + 1}`, time: now(),
        }));
        await prisma.chat.createMany({ data: messages });
        const headers = { 'X-Armygame-User': String(sender.id) };
        expect((await c.request.get('/api/realtime')).status()).toBe(401);
        expect((await c.request.get(`/api/chat/${recipient.id}`)).status()).toBe(401);
        await login(c, outsider.jmeno);
        expect((await c.request.get('/api/realtime', { params: { user: sender.id } })).status()).toBe(401);
        expect((await c.request.get(`/api/chat/${recipient.id}`, { headers })).status()).toBe(401);
        const foreign = await c.request.get(`/api/chat/${recipient.id}`, { params: { user: sender.id } });
        expect(await foreign.json()).toMatchObject({ messages: [] });
        await a.context().clearCookies();
        await c.close();

        const stream = (page: Page) => page.waitForResponse((response) =>
            new URL(response.url()).pathname === '/api/realtime' && response.status() === 200);
        const aReady = stream(a);
        await login(a, sender.jmeno);
        await aReady;
        const bReady = stream(b);
        await login(b, recipient.jmeno);
        await bReady;
        await expect(b.getByTestId('mapa-pozadi')).toHaveAttribute('data-mode', '2d');
        expect(await b.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
        await openChat(a, recipient.jmeno);

        const literal = '<b>doslovný text</b>';
        await send(a, recipient.jmeno, literal);
        const onPhone = conversation(b, sender.jmeno);
        await expect(onPhone.getByText(literal, { exact: true })).toBeInViewport({ timeout: 5000 });
        await expect(onPhone.locator('b')).toHaveCount(0);
        const overflow = await b.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow).toBeLessThanOrEqual(2);
        const screenshot = process.env.ARM14_MOBILE_SCREENSHOT;
        if (screenshot) await b.screenshot({ path: screenshot });

        await send(b, sender.jmeno, 'Odpověď z telefonu');
        await expect(conversation(a, recipient.jmeno).getByText('Odpověď z telefonu')).toBeInViewport({ timeout: 5000 });
        // Stream při reloadu úmyslně ukončíme za skutečným ready eventem. EventSource
        // se musí s Last-Event-ID připojit sám, i když přišel další chat mezi spojeními.
        let resume!: () => void;
        const resumeStream = new Promise<void>((resolve) => { resume = resolve; });
        let interrupted = false;
        await b.route('**/api/realtime?*', async (route) => {
            if (interrupted) {
                await resumeStream;
                await route.continue();
                return;
            }
            interrupted = true;
            const cookie = (await route.request().allHeaders()).cookie;
            const response = await fetch(route.request().url(), { headers: { cookie } });
            expect(response.status).toBe(200);
            const reader = response.body!.getReader();
            const decoder = new TextDecoder();
            let body = '';
            while (!/event: ready\ndata: [^\n]+\n\n/.test(body)) {
                const { done, value } = await reader.read();
                if (done) throw new Error('Realtime stream neposlal ready');
                body += decoder.decode(value, { stream: true });
            }
            await reader.cancel();
            await route.fulfill({ contentType: 'text/event-stream', body });
        });
        const reconnected = b.waitForRequest(async (request) =>
            new URL(request.url()).pathname === '/api/realtime' && !!(await request.headerValue('last-event-id')));
        await b.reload();
        await expect(onPhone.getByText('Odpověď z telefonu')).toBeInViewport();
        await expect(onPhone.getByText('Starší zpráva 1', { exact: true })).toHaveCount(0);
        await onPhone.getByRole('button', { name: 'Starší zprávy' }).tap();
        await expect(onPhone.getByText('Starší zpráva 1', { exact: true })).toHaveCount(1);

        await reconnected;
        await send(a, recipient.jmeno, 'Zpráva bez připojení');
        await expect(onPhone.getByText('Zpráva bez připojení')).toHaveCount(0);
        resume();
        await expect(onPhone.getByText('Zpráva bez připojení')).toHaveCount(1, { timeout: 10000 });
        await b.unroute('**/api/realtime?*');

        // Přejmenování z jiného klienta musí vyvolat nové načtení právě změněného bloku na telefonu.
        const position = tileBlock(city.x, city.y);
        const mapUpdate = b.waitForResponse(async (response) => {
            if (new URL(response.url()).pathname !== '/api/mapa/bloky' || !response.ok()) return false;
            const blocks: MapBlock[] = await response.json();
            return blocks.some((block) => block.x === position.x && block.y === position.y);
        }, { timeout: 4500 });
        await a.locator('#ren').click();
        await a.locator('#in').fill('Přejmenováno QA14');
        await a.locator('#in').press('Enter');
        await expect(a.locator('#ren')).toHaveText('Přejmenováno QA14');
        await mapUpdate;

        const cas = now() + 1;
        await prisma.akce.create({ data: {
            user: sender.id, mesto: city.id, cil: 0, budova: 3, delka: 1, cas, dokonceni: cas, typ: 1,
            typ_jednotky: 0, j1: 0, j2: 0, j3: 0, j4: 0, j5: 0, j6: 0, j7: 0, j8: 0,
        } });
        await expect(a.locator('#hlaska')).toHaveText('Stavba dokončena.', { timeout: 15000 });
        await expect(b.getByText('Stavba dokončena.', { exact: true })).toHaveCount(0);
        expect((await prisma.mesto.findUniqueOrThrow({ where: { id: city.id } })).b3).toBe(1);
    } finally {
        await mobile.close();
        const users = players.map(({ user }) => user.id);
        const cities = players.map(({ city }) => city.id);
        await prisma.realtime_event.deleteMany({ where: { userId: { in: users } } });
        await prisma.chat.deleteMany({ where: { OR: [{ u1: { in: users } }, { u2: { in: users } }] } });
        await prisma.akce.deleteMany({ where: { mesto: { in: cities } } });
        await prisma.mesto.deleteMany({ where: { id: { in: cities } } });
        await prisma.users.deleteMany({ where: { id: { in: users } } });
    }
});
