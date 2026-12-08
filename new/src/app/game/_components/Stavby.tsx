import Link from 'next/link';
import { nazevBudovy } from '@/lib/game/lang';
import type { NabidkaStavby, StavebniFronta } from '@/lib/game/stavby';
import type { Suroviny } from '@/lib/game/vzorce';
import { Odpocet } from '@/app/_components/ui/Odpocet';
import { StavbaForm } from './StavbaForm';
import styles from './stavby.module.scss';

export const SUROVINY = [
  { nazev: 'Stavební materiál', ikona: '🧱' },
  { nazev: 'Železo', ikona: '⚙️' },
  { nazev: 'Ropa', ikona: '🛢️' },
  { nazev: 'Jídlo', ikona: '🌾' },
] as const;

const casFormat = new Intl.DateTimeFormat('cs-CZ', { timeStyle: 'short', timeZone: 'Europe/Prague' });
const terminFormat = new Intl.DateTimeFormat('cs-CZ', {
  dateStyle: 'short', timeStyle: 'medium', timeZone: 'Europe/Prague',
});

export function CenaStavby({ cena }: { cena: Suroviny }) {
  return <span className={styles.cost}>{cena.map((pocet, i) => pocet > 0 && (
    <span key={i} title={SUROVINY[i].nazev} aria-label={`${SUROVINY[i].nazev} ${pocet}`}>
      {SUROVINY[i].ikona} {pocet}
    </span>
  ))}</span>;
}

export function PozadavkyStavby({ nabidka }: { nabidka: NabidkaStavby }) {
  if (nabidka.pozadavky.length === 0) return null;
  return (
    <ul className={styles.requirements}>
      {nabidka.pozadavky.map(p => (
        <li key={`${p.typ}-${p.id}`}>
          {p.nazev}, úroveň {p.nutna} (máš {p.aktualni})
        </li>
      ))}
    </ul>
  );
}

export function StavbaAkce({ nabidka, mestoId, now, label }: {
  nabidka: NabidkaStavby; mestoId: number; now: number; label?: string;
}) {
  if (nabidka.jeMaximum) {
    return <span>{nabidka.uroven === nabidka.maximum ? 'MAX' : 'Maximum ve frontě'}</span>;
  }
  const { id, cilovaUroven, cekani, chyba } = nabidka;
  return (
    <>
      <StavbaForm key={`${mestoId}-${id}-${cilovaUroven}`} mestoId={mestoId} id={id} chyba={chyba}
        label={label ?? `Vylepšit na úroveň ${cilovaUroven}`} />
      {cekani !== null && cekani > 0 && (
        <div>Dostatek surovin v {casFormat.format((now + cekani) * 1000)}</div>
      )}
    </>
  );
}

export function FrontaStaveb({ fronta }: { fronta: StavebniFronta }) {
  if (fronta.length === 0) return <p>Fronta je prázdná</p>;
  return (
    <ul className={styles.queue}>
      {fronta.map(a => (
        <li key={a.id} className={styles.queueItem}>
          <strong>{a.budova !== null && a.cilovaUroven !== null
            ? `${nazevBudovy(a.budova)} → level ${a.cilovaUroven}`
            : 'Budova'}</strong>
          <Odpocet konec={a.konec} />
          <time dateTime={new Date(a.konec * 1000).toISOString()}>{terminFormat.format(a.konec * 1000)}</time>
        </li>
      ))}
    </ul>
  );
}

export function PrehledStaveb({ nabidky, mestoId, now }: {
  nabidky: readonly NabidkaStavby[]; mestoId: number; now: number;
}) {
  return (
    <table className={styles.table}>
      <thead>
        <tr><th>Budova</th><th>Úroveň</th><th>Stavba</th><th>Akce</th></tr>
      </thead>
      <tbody>
        {nabidky.map(nabidka => (
          <tr key={nabidka.id}>
            <td><Link href={`/game/budovy/${nabidka.id}`}>{nazevBudovy(nabidka.id)}</Link></td>
            <td>{nabidka.uroven}</td>
            <td>
              {!nabidka.jeMaximum && (
                <>
                  <CenaStavby cena={nabidka.cena} />
                  <div>{nabidka.delka} s · {nabidka.spotreba} obyv.</div>
                </>
              )}
              <PozadavkyStavby nabidka={nabidka} />
            </td>
            <td><StavbaAkce nabidka={nabidka} mestoId={mestoId} now={now} label={`Vylepšit na ${nabidka.cilovaUroven}`} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
