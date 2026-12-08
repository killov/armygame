'use client';

import { useActionState, useState } from 'react';
import { tradeAction } from '@/app/actions/trade';
import { Tlacitko } from '@/app/_components/ui/Tlacitko';
import { LANG } from '@/lib/game/lang';
import { cenaObchodu, DELKA_OBCHODU, OBCHOD, potrebniObchodnici, type DruhObchodu } from '@/lib/game/obchod';
import { SUROVINY } from '@/lib/game/suroviny';
import type { Suroviny } from '@/lib/game/vzorce';
import type { VysledekObchodu } from '@/services/obchod';
import styles from './market.module.scss';

const LABELS = {
  [OBCHOD.Prodej]: { panel: LANG[129], submit: 'Prodat', hotovo: 'Prodej byl zařazen. Peníze dorazí po dokončení obchodu.' },
  [OBCHOD.Nakup]: { panel: LANG[130], submit: 'Koupit', hotovo: 'Nákup byl zařazen. Suroviny jsou na cestě.' },
  [OBCHOD.Preprava]: { panel: LANG[70], submit: 'Odeslat', hotovo: 'Suroviny byly odeslány.' },
};

interface MarketFormProps {
  mestoId: number;
  cil: { id: number; jmeno: string; x: number; y: number } | null;
  zasoby: Suroviny;
  penize: number;
  banka: number;
  volni: number;
  celkem: number;
}

export default function MarketForm({ mestoId, cil, zasoby, penize, banka, volni, celkem }: MarketFormProps) {
  const [druh, setDruh] = useState<DruhObchodu>(cil ? OBCHOD.Preprava : OBCHOD.Prodej);
  return (
    <>
      <p>Počet dostupných obchodníků <strong>{volni}/{celkem}</strong></p>
      <p>Peníze v bance <strong>{penize.toLocaleString('cs-CZ')} / {banka.toLocaleString('cs-CZ')}</strong></p>
      <div className={styles.modes} aria-label="Druh obchodu" role="group">
        {([OBCHOD.Prodej, OBCHOD.Nakup, OBCHOD.Preprava] as const).map(mode => (
          <button key={mode} type="button" aria-pressed={mode === druh} onClick={() => setDruh(mode)}>
            {LABELS[mode].panel}
          </button>
        ))}
      </div>
      <MarketOrderForm key={druh} mestoId={mestoId} cil={cil} druh={druh} zasoby={zasoby} />
    </>
  );
}

function MarketOrderForm({ mestoId, cil, druh, zasoby }: Pick<MarketFormProps, 'mestoId' | 'cil' | 'zasoby'> & {
  druh: DruhObchodu;
}) {
  const [mnozstvi, setMnozstvi] = useState(['', '', '', '']);
  const [x, setX] = useState('');
  const [y, setY] = useState('');
  const [vysledek, submit, pending] = useActionState<VysledekObchodu | null, FormData>(async (_, form) => {
    try {
      const result = await tradeAction(mestoId, druh, cil?.id ?? null, form);
      if (result.success) setMnozstvi(['', '', '', '']);
      return result;
    } catch {
      return { success: false, error: 'Obchod se nepodařilo zařadit' };
    }
  }, null);
  const suma = mnozstvi.reduce((sum, n) => sum + (Number(n) || 0), 0);

  return (
    <form action={submit} className={styles.form}>
      {druh === OBCHOD.Preprava && (
        cil
          ? <p>Cílové město <strong>{cil.jmeno} [{cil.x}|{cil.y}]</strong></p>
          : <fieldset className={styles.coords}>
              <legend>Souřadnice cílového města</legend>
              <label>X <input type="number" name="cilX" value={x} onChange={e => setX(e.target.value)} required /></label>
              <label>Y <input type="number" name="cilY" value={y} onChange={e => setY(e.target.value)} required /></label>
            </fieldset>
      )}
      <div className={styles.resources}>
        {SUROVINY.map(({ nazev, ikona }, i) => (
          <label key={nazev}>
            <span><span aria-hidden>{ikona}</span> {nazev}</span>
            <input
              aria-label={nazev}
              type="number"
              name={`s${i + 1}`}
              min={0}
              value={mnozstvi[i]}
              onChange={e => setMnozstvi(mnozstvi.map((n, j) => j === i ? e.target.value : n))}
            />
            {druh !== OBCHOD.Nakup && <span> / {zasoby[i]}</span>}
          </label>
        ))}
      </div>
      <p>
        Potřeba obchodníků <strong>{potrebniObchodnici(suma)}</strong> · Doba transportu {DELKA_OBCHODU} s
      </p>
      {druh !== OBCHOD.Preprava && (
        <p>{druh === OBCHOD.Prodej ? 'Hodnota prodeje' : 'Cena nákupu'} <strong>{cenaObchodu(druh, suma)} peněz</strong></p>
      )}
      <Tlacitko type="submit" disabled={pending}>{LABELS[druh].submit}</Tlacitko>
      {vysledek && <p role={vysledek.success ? 'status' : 'alert'}>
        {vysledek.success ? LABELS[druh].hotovo : vysledek.error}
      </p>}
    </form>
  );
}
