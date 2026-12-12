import 'reflect-metadata';
import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import { DatabaseService } from '@/db/DatabaseService';
import { CityService } from '@/services/CityService';
import { dohonStavRequestu } from '@/services/engine/request';
import { type SurovinaId } from '@/lib/game/data';
import { LANG, nazevBudovy } from '@/lib/game/lang';
import { banka, jeBudovaId, penize, produkce as hodinovaProdukce, sklad, stavbaUrychleni } from '@/lib/game/vzorce';
import { OBCHOD, obchodnici } from '@/lib/game/obchod';
import { jeIdMesta } from '@/services/obchod';
import { Odpocet } from '@/app/_components/ui/Odpocet';
import { PrehledVyzkumu } from '../../_components/PrehledVyzkumu';
import { PrehledVycviku } from '../../_components/PrehledVycviku';
import { getAktualniMesto } from '@/lib/game/aktualniMesto';
import { CenaStavby, FrontaStaveb, PozadavkyStavby, PrehledStaveb, StavbaAkce, SUROVINY } from '../../_components/Stavby';
import MarketForm from './MarketForm';

const BUDOVA_IKONY: Record<number, string> = {
  1: '🏛️', 2: '🧱', 3: '⚙️', 4: '🛢️', 5: '🌾',
  6: '📦', 7: '🔬', 8: '🏦', 9: '🏪', 10: '⚔️', 11: '🔧',
};

// Inline styles matching the dark military theme
const pageStyle: React.CSSProperties = { maxWidth: 900, margin: '0 auto' };
const headerStyle: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px',
  padding: '10px 14px', background: 'rgba(20,20,20,0.7)', border: '1px solid #555',
  borderRadius: '5px',
};
const titleStyle: React.CSSProperties = { fontSize: '1.2rem', fontWeight: 700, color: '#FF6600', margin: 0 };
const levelStyle: React.CSSProperties = { color: '#aaa', fontSize: '0.85rem' };
const iconStyle: React.CSSProperties = { fontSize: '2rem' };
const cardStyle: React.CSSProperties = {
  background: 'rgba(20,20,20,0.7)', border: '1px solid #555', borderRadius: '5px',
  padding: '12px 14px', color: '#ddd', marginBottom: '12px',
};
const sectionTitleStyle: React.CSSProperties = {
  fontSize: '0.95rem', fontWeight: 700, color: '#FF6600', marginBottom: '8px', marginTop: '4px',
};
const infoRowStyle: React.CSSProperties = {
  display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', color: '#bbb', padding: '2px 0',
};

export default async function BuildingDetailPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ cil?: string | string[] }>;
}) {
  const { id } = await params;
  const buildingId = Number(id);
  if (!jeBudovaId(buildingId)) notFound();

  await dohonStavRequestu();
  const { mesto: city, user: aktualniUser } = await getAktualniMesto();
  const db = new DatabaseService();
  const cityService = new CityService(db);
  const prehled = await cityService.getBuildingOverview(
    aktualniUser.id, city.id, buildingId === 5, buildingId === 10 || buildingId === 11, buildingId === 9,
  );
  if (!prehled) redirect('/game');
  const { mesto: updatedCity, user, zasoby, produkce, fronta, nabidky, now, armanniSpotreba,
    frontaVycviku, volniObyvatele, obchod } = prehled;
  const nabidka = nabidky[buildingId - 1];
  const { uroven: level, maximum } = nabidka;
  const cilParam = buildingId === 9 && level > 0 ? (await searchParams).cil : undefined;
  const cilId = typeof cilParam === 'string' && cilParam.trim() ? Number(cilParam) : NaN;
  const cil = jeIdMesta(cilId) && cilId !== city.id
    ? await db.client.mesto.findUnique({ where: { id: cilId }, select: { id: true, jmeno: true, x: true, y: true } })
    : null;

  function renderContent() {
    switch (buildingId) {
      case 1:
        return (
          <>
            <section style={cardStyle}>
              <h2 style={sectionTitleStyle}>Rychlost výstavby</h2>
              <div style={infoRowStyle}>
                <span>Aktuální čas stavby</span><strong>{Math.round(stavbaUrychleni(level) * 100)} %</strong>
              </div>
              {level < maximum && (
                <div style={infoRowStyle}>
                  <span>Čas stavby na další úrovni</span><strong>{Math.round(stavbaUrychleni(level + 1) * 100)} %</strong>
                </div>
              )}
            </section>
            <section>
              <h2>Fronta staveb</h2>
              <FrontaStaveb fronta={fronta} />
            </section>
            <section>
              <h2>Přehled staveb</h2>
              <PrehledStaveb nabidky={nabidky} mestoId={city.id} now={now} />
            </section>
          </>
        );
      case 2: case 3: case 4: case 5: {
        const surovina = (buildingId - 1) as SurovinaId;
        const nazev = SUROVINY[surovina - 1].nazev;
        const gross = hodinovaProdukce(surovina, level);
        const net = produkce[surovina - 1];
        return (
          <section style={cardStyle}>
            <h2 style={sectionTitleStyle}>Produkce · {nazev}</h2>
            <div style={infoRowStyle}><span>Aktuální zásoby</span><strong>{zasoby[surovina - 1]}</strong></div>
            <div style={infoRowStyle}><span>Aktuální produkce</span><strong>{buildingId === 5 ? gross : net}/h</strong></div>
            {level < maximum && (
              <div style={infoRowStyle}>
                <span>Produkce na další úrovni</span><strong>{hodinovaProdukce(surovina, level + 1)}/h</strong>
              </div>
            )}
            {buildingId === 5 && (
              <>
                <div style={infoRowStyle}><span>Spotřeba obyvatel</span><strong>{updatedCity.populace}/h</strong></div>
                <div style={infoRowStyle}><span>Spotřeba jednotek</span><strong>{armanniSpotreba}/h</strong></div>
                <div style={infoRowStyle}><span>Čistá produkce</span><strong>{net}/h</strong></div>
              </>
            )}
            <details>
              <summary>Produkce podle úrovně</summary>
              <table>
                <thead><tr><th>Úroveň</th><th>Produkce za hodinu</th></tr></thead>
                <tbody>
                  {Array.from({ length: maximum + 1 }, (_, uroven) => (
                    <tr key={uroven}><td>{uroven}</td><td>{hodinovaProdukce(surovina, uroven)}</td></tr>
                  ))}
                </tbody>
              </table>
            </details>
          </section>
        );
      }
      case 6:
        return (
          <section style={cardStyle}>
            <h2 style={sectionTitleStyle}>Kapacita skladu</h2>
            <div style={infoRowStyle}><span>Aktuální kapacita</span><strong>{sklad(level)}</strong></div>
            {level < maximum && (
              <div style={infoRowStyle}><span>Kapacita na další úrovni</span><strong>{sklad(level + 1)}</strong></div>
            )}
            {SUROVINY.map(({ nazev }, i) => (
              <div key={nazev} style={infoRowStyle}><span>{nazev}</span><strong>{zasoby[i]}</strong></div>
            ))}
          </section>
        );
      case 7:
        return <section style={cardStyle}><PrehledVyzkumu mesto={updatedCity} /></section>;

      case 9: {
        return obchod && (
          <>
            <section style={cardStyle}>
              {level < maximum && (
                <p>Počet obchodníků na další úrovni <strong>{obchodnici(level + 1)}</strong></p>
              )}
              <MarketForm
                key={`${city.id}:${cil?.id ?? ''}`}
                mestoId={city.id}
                cil={cil}
                penize={penize(user.penize, user.banka)}
                banka={user.banka}
                zasoby={zasoby}
                volni={obchod.volni}
                celkem={obchod.obchodnici}
              />
            </section>
            <section style={cardStyle} aria-labelledby="market-transports">
              <h2 id="market-transports" style={sectionTitleStyle}>Probíhající transporty</h2>
              {obchod.transporty.length === 0 ? <p>Žádné probíhající transporty</p> : (
                <ul>
                  {obchod.transporty.map(t => (
                    <li key={t.id}>
                      {t.budova === OBCHOD.Prodej ? 'Prodej surovin' : t.cil ? `Transport do ${t.cil}` : 'Nákup surovin'}
                      {' · '}<Odpocet konec={t.cas} opakovatObnovu />
                      {' · '}Obchodníci {t.obchodniku}
                      {t.budova === OBCHOD.Prodej ? <div>{t.naklad[0]} peněz</div> : <CenaStavby cena={t.naklad} />}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        );
      }

      case 10:
      case 11:
        return (
          <section style={cardStyle}>
            <PrehledVycviku mesto={updatedCity} user={user} budova={buildingId}
              zasoby={zasoby} fronta={frontaVycviku} populace={volniObyvatele} />
          </section>
        );

      case 8:
        return (
          <section style={cardStyle}>
            <h2 style={sectionTitleStyle}>Kapacita banky</h2>
            <div style={infoRowStyle}><span>Kapacita ve městě</span><strong>{banka(level)}</strong></div>
            {level < maximum && (
              <div style={infoRowStyle}><span>Kapacita na další úrovni</span><strong>{banka(level + 1)}</strong></div>
            )}
            <div style={infoRowStyle}><span>Celková kapacita banky</span><strong>{user.banka}</strong></div>
            <div style={infoRowStyle}><span>Peníze v bance</span><strong>{penize(user.penize, user.banka)}</strong></div>
          </section>
        );
    }
  }

  return (
    <div style={pageStyle}>
      <Link href="/game/budovy">← Zpět na budovy</Link>
      {' · '}<Link href={`/game/faq?sekce=budovy&id=${buildingId}`}>{LANG[136]}</Link>
      <header style={headerStyle}>
        <span style={iconStyle} aria-hidden>{BUDOVA_IKONY[buildingId]}</span>
        <div>
          <h1 style={titleStyle}>{nazevBudovy(buildingId)}</h1>
          <div style={levelStyle}>Úroveň {level} / {maximum}</div>
        </div>
      </header>
      {(level > 0 || buildingId <= 6 || buildingId === 8) && renderContent()}
      {buildingId !== 1 && (
        <section style={cardStyle}>
          <h2 style={sectionTitleStyle}>{nabidka.jeMaximum ? 'Stavba' : `Stavba na úroveň ${nabidka.cilovaUroven}`}</h2>
          {!nabidka.jeMaximum && (
            <>
              <div style={infoRowStyle}><span>Cena</span><CenaStavby cena={nabidka.cena} /></div>
              <div style={infoRowStyle}><span>Doba stavby</span><strong>{nabidka.delka} s</strong></div>
              <div style={infoRowStyle}><span>Přírůstek obyvatel</span><strong>{nabidka.spotreba}</strong></div>
            </>
          )}
          <PozadavkyStavby nabidka={nabidka} />
          <StavbaAkce nabidka={nabidka} mestoId={city.id} now={now} />
        </section>
      )}
    </div>
  );
}
