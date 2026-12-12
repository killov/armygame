'use client';

import { createContext, useContext, useEffect, useEffectEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { RealtimeEvents } from '@/lib/game/realtime';
import { useHlaska } from './Hlaska';

type EventName = keyof RealtimeEvents;
const EVENT_NAMES: EventName[] = ['ready', 'chat', 'mapa_refresh', 'akce_done'];
const RealtimeContext = createContext<EventTarget | null>(null);

export function useRealtimeEvent<K extends EventName>(name: K, callback: (data: RealtimeEvents[K]) => void) {
    const bus = useContext(RealtimeContext);
    const notify = useEffectEvent(callback);
    useEffect(() => {
        function handle(event: Event) {
            notify((event as CustomEvent<RealtimeEvents[K]>).detail);
        }
        bus?.addEventListener(name, handle);
        return () => bus?.removeEventListener(name, handle);
    }, [bus, name]);
}

export function RealtimeProvider({ userId, after, children }: { userId: number; after: string; children: React.ReactNode }) {
    const [bus] = useState(() => new EventTarget());
    const [initialCursor] = useState(after);
    const router = useRouter();
    const hlaska = useHlaska();

    useEffect(() => {
        const source = new EventSource(`/api/realtime?user=${userId}&after=${initialCursor}`);
        let actionTimer: ReturnType<typeof setTimeout> | null = null;
        const actions: string[] = [];

        for (const name of EVENT_NAMES) {
            source.addEventListener(name, (event: MessageEvent<string>) => {
                const data = JSON.parse(event.data);
                bus.dispatchEvent(new CustomEvent(name, { detail: data }));
                if (name !== 'akce_done') return;

                actions.push((data as RealtimeEvents['akce_done']).text);
                if (actionTimer !== null) return;
                actionTimer = setTimeout(() => {
                    hlaska(actions.length === 1 ? actions[0] : `Dokončené akce: ${actions.length}`, 1);
                    actions.length = 0;
                    actionTimer = null;
                    router.refresh();
                }, 100);
            });
        }
        return () => {
            source.close();
            if (actionTimer !== null) clearTimeout(actionTimer);
        };
    }, [bus, hlaska, initialCursor, router, userId]);

    return <RealtimeContext.Provider value={bus}>{children}</RealtimeContext.Provider>;
}
