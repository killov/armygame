import { useEffect, useRef, useState } from 'react';
import { blockKey, MAX_BLOCK_REQUEST, type BlockQuery, type MapBlock } from '@/lib/game/mapBlocks';
import { useRealtimeEvent } from '../Realtime';

const REFRESH_MS = 8_000;
const MAX_CACHED_BLOCKS = 144;

export function useMapBlocks(requestKey: string) {
    const cache = useRef(new Map<string, MapBlock>());
    const [blocks, setBlocks] = useState(() => new Map<string, MapBlock>());
    const [failed, setFailed] = useState(false);
    const refreshCurrent = useRef<(() => void) | null>(null);

    useRealtimeEvent('mapa_refresh', ({ blocks }) => {
        const visible = new Set(requestKey.split(','));
        if (blocks.some((block) => visible.has(blockKey(block)))) refreshCurrent.current?.();
    });
    // Po odpojení server nemá klientův snapshot. Cache se ověří proti aktuálním verzím.
    useRealtimeEvent('ready', () => refreshCurrent.current?.());

    useEffect(() => {
        if (!requestKey) return;
        const keys = requestKey.split(',');
        const controller = new AbortController();
        let busy = false;
        let pending = false;
        async function refresh() {
            if (controller.signal.aborted || document.hidden) return;
            if (busy) {
                pending = true;
                return;
            }
            busy = true;
            try {
                const queries = keys.map((key): BlockQuery => {
                    const [x, y] = key.split(':').map(Number);
                    return { x, y, version: cache.current.get(key)?.version ?? null };
                });
                const changed: MapBlock[] = [];
                for (let start = 0; start < queries.length; start += MAX_BLOCK_REQUEST) {
                    const response = await fetch('/api/mapa/bloky', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(queries.slice(start, start + MAX_BLOCK_REQUEST)),
                        signal: controller.signal,
                    });
                    if (!response.ok) throw new Error('Načtení mapy selhalo.');
                    changed.push(...await response.json() as MapBlock[]);
                }
                if (controller.signal.aborted) return;

                const next = new Map(cache.current);
                for (const block of changed) next.set(blockKey(block), block);
                for (const key of keys) {
                    const block = next.get(key);
                    if (block) {
                        next.delete(key);
                        next.set(key, block);
                    }
                }
                while (next.size > Math.max(MAX_CACHED_BLOCKS, keys.length)) {
                    const oldest = next.keys().next().value;
                    if (oldest !== undefined) next.delete(oldest);
                }
                cache.current = next;
                if (changed.length > 0) setBlocks(next);
                setFailed(false);
            } catch {
                if (!controller.signal.aborted) setFailed(true);
            } finally {
                busy = false;
                if (pending) {
                    pending = false;
                    void refresh();
                }
            }
        }

        refreshCurrent.current = refresh;
        void refresh();
        const timer = window.setInterval(refresh, REFRESH_MS);
        window.addEventListener('focus', refresh);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            refreshCurrent.current = null;
            controller.abort();
            window.clearInterval(timer);
            window.removeEventListener('focus', refresh);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, [requestKey]);

    return { blocks, failed };
}
