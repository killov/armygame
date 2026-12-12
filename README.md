# Armygame

Prohlížečová strategie. Aplikace běží na Next.js 16 (App Router), Reactu a TypeScriptu. Herní stav ukládá Prisma do MySQL 8.

## Spuštění v Dockeru

Z kořene čistého klonu spusť s Docker Compose v2:

```bash
docker compose up
```

Compose sestaví Node image z `package-lock.json`, počká na MySQL, nasadí migrace a naplní prázdný svět mapou 400 × 400. Otevři [localhost:3000](http://localhost:3000), zaregistruj se a založ město. Worker se připojí po startu aplikace. Data zůstanou v Docker volume `db_data` po zastavení stacku.

Výchozí heslo MySQL a `JWT_SECRET` jsou určené pro místní vývoj. Podepisovací klíč lze před startem nastavit proměnnou `JWT_SECRET`.

## Vývoj a testy

Pro běh mimo Docker image potřebuješ Node.js 20.19 nebo novější, npm a dostupnou MySQL 8. `npm ci` nainstaluje závislosti a vygeneruje Prisma Client. `npm run dev` vytvoří chybějící `.env` ze vzoru, aplikuje migrace a spustí idempotentní seed. Pro dokončování akcí bez požadavků hráčů spusť v dalším terminálu `npm run worker`.

Příkazy `npm run dev`, `npm run worker` a `npm test` při prvním spuštění vytvoří chybějící `.env` z `.env.example`. Výchozí adresa MySQL `db:3306` funguje ve WorkMux. Pokud spouštíš kontroly z hosta proti běžícímu Compose, použij spojení na port 3306 na loopbacku. Proměnná `DATABASE_URL` z prostředí má přednost před `.env`. Aplikace vyžaduje `JWT_SECRET` pro podepisování session.

```bash
npm ci
export DATABASE_URL=mysql://root:armygame@127.0.0.1:3306/armygame
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Vitest ověřuje herní výpočty a engine. Integrační část potřebuje přístup k MySQL s oprávněním vytvořit databázi s příponou `_test`, ve které běží migrace i čištění tabulek mezi testy.

Playwright spouští Chromium proti běžící aplikaci a workeru se stejnou testovací databází. Testy v ní zakládají hráče a urychlují splatnost herních akcí. `QA_BASE_URL` může přepsat výchozí `http://localhost:3000`, `DATABASE_URL` určuje přímé spojení testů s MySQL. Příkaz `npm run test:e2e -- flow-arm16-hra` ověří průchod od registrace až po doručení zprávy druhému hráči. Plná sada pokrývá také mobilní průchody, bitvu, pozvánky do státu a obnovení realtime spojení.

## Architektura

- **Aplikace** v `src/app` vykresluje herní stránky, obsluhuje serverové akce a API. Herní pravidla jsou v `src/lib`, `src/services` a `src/repositories`. Statické obrázky a modely mapy jsou v `public`.
- **Worker** v `scripts/worker.ts` přes stejnou MySQL dokončuje splatné stavby, výzkum, výcvik, obchod a pohyb jednotek. Také obsluhuje hladomor a aktualizuje mapu a statistiky.
- **Realtime** je součástí aplikace. Prohlížeč odesílá chat přes HTTP a odebírá události přes Server-Sent Events. Aplikace i worker zapisují doručovací záznamy ve stejné transakci jako herní změnu. Klient po přerušení naváže pomocí `Last-Event-ID`. Změny mapy se přenášejí přes verze viditelných bloků.
- **Databáze** obsahuje hráče, města, mapu, plán akcí, historii chatu a realtime záznamy. Schéma a migrace jsou v `prisma`, prvotní svět vytváří `prisma/seed.ts`.
