'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Tlacitko } from '@/app/_components/ui/Tlacitko';
import { recallArmySupportAction } from '@/app/actions/army';

export function StahnoutPodporu({ mestoId, podporaId }: { mestoId: number; podporaId: number }) {
    const [error, setError] = useState('');
    const [pending, startTransition] = useTransition();
    const router = useRouter();

    return (
        <>
            <Tlacitko disabled={pending} onClick={() => startTransition(async () => {
                setError('');
                try {
                    const result = await recallArmySupportAction(mestoId, podporaId);
                    if (result.success) router.refresh();
                    else setError(result.error);
                } catch {
                    setError('Podporu se nepodařilo stáhnout.');
                }
            })}>Stáhnout podporu</Tlacitko>
            {error && <p role="status">{error}</p>}
        </>
    );
}
