# armygame – Next.js přepis

Next 16 (App Router) + Prisma 5 (MySQL 8) + Ironbean DI + SCSS moduly.

## Dev

```bash
npm install      # postinstall spustí prisma generate
npm run dev      # predev: založí .env z .env.example, prisma migrate deploy, prisma db seed
```

Výchozí `.env.example` míří na `mysql://root:armygame@db:3306/armygame` (sourozenecká služba `db`
ve WorkMux session). Jinou DB nastav v `.env` nebo proměnnou `DATABASE_URL`; `JWT_SECRET` je povinný.

Migrace `1_users_heslo_bcrypt` rozšiřuje `users.heslo` na 60 znaků kvůli bcryptu; staré md5 hesla z `armygame.sql` se přehashují při prvním přihlášení.

Seed (`prisma/seed.ts`, port `install.php`) vygeneruje mapu 400×400 a 40×40 bloků; naplněné tabulky přeskočí.

## Chat a realtime

Herní rám používá jeden SSE stream na kartu prohlížeče. Zprávy se odesílají běžným
HTTP POSTem a stream používá stávající session cookie, takže Next aplikace obslouží
obě strany bez samostatné WebSocket služby. Soukromá historie zůstává v tabulce
`chat`. Ke zprávám a dokončeným akcím vzniká ve stejné transakci doručovací záznam
v MySQL, díky kterému Next a worker sdílí události a prohlížeč je po výpadku dočte
přes `Last-Event-ID`. Worker záznamy po 24 hodinách uklízí.

Stream posílá `mapa_refresh` při změně verzí v `mapa_bloky`. Herní rám znovu
ověří viditelné bloky a po návratu do jiné oblasti porovná verze jejích bloků.
Po obnovení spojení klient ověří viditelnou mapu i bez historie těchto událostí.

## Lokálně přes compose

```bash
docker compose up    # db (mysql:8.0) + app na http://localhost:3000 + worker herních událostí
```

## Skripty

| skript | co dělá |
| --- | --- |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest (herní data a texty proti `inc/data.php` / `lang/cz.php`, generátor mapy; engine proti DB `<DATABASE_URL>_test`) |
| `npm run build` | produkční build |
| `npm run worker` | engine herních událostí (náhrada `bin/daemon.php`): dokončuje akce, hladomor, úlohy z `tasks` |
| `npm run db:reset` | smaže DB, pustí migrace a seed |
