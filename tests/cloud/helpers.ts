import { expect, type Page } from '@playwright/test';
import type { PrismaClient } from '@prisma/client';

export const unikat = (p: string) => p + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);

export async function sousedniVolnaPole(prisma: PrismaClient) {
    // Páruj volná pole mimo oblast, do které zakládají města registrační testy.
    const [leve] = await prisma.$queryRaw<{ x: number; y: number }[]>`
        SELECT l.x, l.y
        FROM mapa l
        JOIN mapa p ON p.x = l.x + 1 AND p.y = l.y
        WHERE l.x BETWEEN 80 AND 150 AND l.y BETWEEN 80 AND 150
            AND l.typ = 0 AND p.typ = 0 AND l.stat = 0 AND p.stat = 0
        ORDER BY l.x, l.y
        LIMIT 1
    `;
    if (!leve) throw new Error('V testovací oblasti chybí dvě sousední volná pole.');
    return [leve, { x: leve.x + 1, y: leve.y }] as const;
}

export async function registruj(page: Page, jmeno: string, heslo = 'heslo123') {
    await page.goto('/?tab=register');
    await page.locator('input[name=jmeno]').fill(jmeno);
    await page.locator('input[name=email]').fill(`${jmeno}@example.cz`);
    await page.locator('input[name=heslo]').fill(heslo);
    await page.locator('input[name=heslo_znovu]').fill(heslo);
    await page.locator('input[type=submit]').click();
    await page.waitForURL('**/zalozit-mesto');
}

export async function zalozMesto(page: Page, jmeno: string, smer: string) {
    await page.locator('input[name=jmeno]').fill(jmeno);
    await page.selectOption('select[name=smer]', smer);
    await page.locator('input[type=submit]').click();
    await page.waitForURL(/\/game$/, { timeout: 30_000 });
    await expect(page.locator('h1').first()).toHaveText(jmeno);
}
