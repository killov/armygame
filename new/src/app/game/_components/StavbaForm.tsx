'use client';

import { useActionState } from 'react';
import { startBuildingAction } from '@/app/actions/city';
import type { BudovaId } from '@/lib/game/data';
import type { VysledekStavby } from '@/services/CityService';
import styles from './stavby.module.scss';

export function StavbaForm({ mestoId, id, label, chyba }: {
  mestoId: number; id: BudovaId; label: string; chyba: string | null;
}) {
  const [vysledek, submit, pending] = useActionState<VysledekStavby | null, FormData>(
    () => startBuildingAction(mestoId, id),
    null,
  );
  return (
    <form action={submit}>
      <button type="submit" className={styles.button} disabled={pending}>{label}</button>
      {vysledek?.success === false
        ? <p className={styles.message} role="alert">{vysledek.error}</p>
        : chyba && <p className={styles.message}>{chyba}</p>}
    </form>
  );
}
