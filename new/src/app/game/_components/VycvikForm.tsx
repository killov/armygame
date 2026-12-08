'use client';

import { useActionState } from 'react';
import styles from './stavby.module.scss';

export function VycvikForm({ akce, label, maximum, jednotka }: {
  akce: (data: FormData) => Promise<{ success: boolean; error?: string }>;
  label: string;
  maximum?: number;
  jednotka?: string;
}) {
  const [vysledek, submit, pending] = useActionState(
    (_: { success: boolean; error?: string } | null, data: FormData) => akce(data),
    null,
  );
  return (
    <form action={submit}>
      {maximum !== undefined && (
        <label>
          Počet{' '}
          <input type="number" name="pocet" min={1} max={maximum} step={1} required
            defaultValue={1} aria-label={`Počet – ${jednotka}`} className={styles.quantity} />
        </label>
      )}
      <button type="submit" className={styles.button} disabled={pending}>{label}</button>
      {vysledek?.success === false && <p className={styles.message} role="alert">{vysledek.error}</p>}
    </form>
  );
}
