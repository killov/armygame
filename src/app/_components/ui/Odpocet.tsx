'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { cas } from '@/lib/game/suroviny';
import { useHerniCas } from './HerniHodiny';

/** Odpočet do `konec` (unix s) ve formátu cas(); doběhnutím obnoví stránku, ať server akci zpracuje. */
export function Odpocet({ konec, opakovatObnovu = false }: { konec: number; opakovatObnovu?: boolean }) {
    const router = useRouter();
    const zbyva = Math.max(0, konec - useHerniCas());
    const hotovo = zbyva === 0;
    const bezelo = useRef(!hotovo);

    useEffect(() => {
        if (!hotovo) return;
        if (opakovatObnovu) {
            // Worker může držet splatnou akci zamčenou i během prvního obnovení.
            router.refresh();
            let zbyvaPokusu = 6;
            const interval = window.setInterval(() => {
                router.refresh();
                if (--zbyvaPokusu === 0) window.clearInterval(interval);
            }, 2000);
            return () => window.clearInterval(interval);
        }
        if (!bezelo.current) return;
        bezelo.current = false;
        router.refresh();
    }, [hotovo, opakovatObnovu, router]);

    return <span>{cas(zbyva)}</span>;
}
