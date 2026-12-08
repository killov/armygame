import 'reflect-metadata';
import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import { DatabaseService } from '@/db/DatabaseService';
import { CityService } from '@/services/CityService';
import { dohonStavRequestu } from '@/services/engine/request';
import { type SurovinaId } from '@/lib/game/data';
import { nazevBudovy } from '@/lib/game/lang';
import { banka, jeBudovaId, produkce as hodinovaProdukce, sklad, stavbaUrychleni } from '@/lib/game/vzorce';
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

export default async function BuildingDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const buildingId = Number(id);
  if (!jeBudovaId(buildingId)) notFound();

  await dohonStavRequestu();
  const { mesto: city, user: aktualniUser } = await getAktualniMesto();
  const cityService = new CityService(new DatabaseService());
  if (buildingId === 9 && city.b9 > 0) {
    await cityService.refreshLegacyResources(aktualniUser.id, city.id);
  }
  const prehled = await cityService.getBuildingOverview(aktualniUser.id, city.id, buildingId === 5, buildingId === 10 || buildingId === 11);
  if (!prehled) redirect('/game');
  const { mesto: updatedCity, user, zasoby, produkce, fronta, nabidky, now, armanniSpotreba,
    frontaVycviku, volniObyvatele } = prehled;
  const nabidka = nabidky[buildingId - 1];
  const { uroven: level, maximum } = nabidka;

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

      // === 9: Market ===
      case 9: {
        return (
          <>
            <div style={cardStyle}>
              <div style={sectionTitleStyle}>🏪 Tržiště</div>
              <MarketForm
                mestoId={city.id}
                penize={user?.penize ?? 0}
                surovina1={zasoby[0]}
                surovina2={zasoby[1]}
                surovina3={zasoby[2]}
                surovina4={zasoby[3]}
              />
            </div>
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
          </section>
        );
    }
  }

  return (
    <div style={pageStyle}>
      <Link href="/game/budovy">← Zpět na budovy</Link>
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
