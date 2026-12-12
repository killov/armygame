'use client';

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Okno } from '@/app/_components/ui/Okno';
import { Tlacitko } from '@/app/_components/ui/Tlacitko';
import { CHAT_ACCOUNT_HEADER, MAX_CHAT_LENGTH, type ChatMessage, type ChatPage, type ChatPlayer } from '@/lib/game/realtime';
import { useRealtimeEvent } from './Realtime';
import styles from './chat.module.scss';

interface ChatWindow extends ChatPlayer {
    minimized: boolean;
}

const timeFormat = new Intl.DateTimeFormat('cs-CZ', { dateStyle: 'short', timeStyle: 'short' });

function chatFetch(userId: number, url: string, init?: RequestInit) {
    const headers = new Headers(init?.headers);
    headers.set(CHAT_ACCOUNT_HEADER, String(userId));
    return fetch(url, { ...init, headers });
}

function storedWindows(key: string): ChatWindow[] {
    try {
        const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
        if (Array.isArray(stored)) {
            return stored.filter((entry) => entry && Number.isInteger(entry.id) && entry.id > 0
                && typeof entry.jmeno === 'string' && typeof entry.minimized === 'boolean');
        }
    } catch {
        // Chat zůstává funkční bez přístupu k úložišti.
    }
    return [];
}

export function ChatDock({ userId }: { userId: number }) {
    const key = `armygame.chat.${userId}`;
    const [windows, setWindows] = useState<ChatWindow[] | null>(null);
    const [search, setSearch] = useState(false);
    const active = windows?.findLast((window) => !window.minimized)?.id;

    useEffect(() => {
        const frame = requestAnimationFrame(() => setWindows((current) => current ?? storedWindows(key)));
        return () => cancelAnimationFrame(frame);
    }, [key]);

    useEffect(() => {
        if (!windows) return;
        try {
            localStorage.setItem(key, JSON.stringify(windows));
        } catch {
            // Stav oken se zachová do obnovení stránky.
        }
    }, [key, windows]);

    function open(player: ChatPlayer) {
        setWindows((current) => [
            ...(current ?? storedWindows(key)).filter(({ id }) => id !== player.id),
            { ...player, minimized: false },
        ]);
    }

    useRealtimeEvent('chat', ({ player, message }) => {
        if (message.u2 === userId && player.id !== active) open(player);
    });

    return (
        <aside className={styles.dock} aria-label="Soukromý chat">
            <div className={styles.windows}>
                {windows?.map((player) => (
                    <Conversation
                        key={player.id}
                        player={player}
                        userId={userId}
                        active={player.id === active}
                        onExpand={() => open(player)}
                        onMinimize={() => setWindows((current) => current?.map((entry) =>
                            entry.id === player.id ? { ...entry, minimized: true } : entry,
                        ) ?? [])}
                        onClose={() => setWindows((current) => current?.filter(({ id }) => id !== player.id) ?? [])}
                    />
                ))}
            </div>
            <div className={styles.launcher}>
                {search && <PlayerSearch userId={userId} onSelect={(player) => { open(player); setSearch(false); }} />}
                <Tlacitko aria-expanded={search} onClick={() => setSearch(!search)}>Chat</Tlacitko>
            </div>
        </aside>
    );
}

function PlayerSearch({ userId, onSelect }: { userId: number; onSelect: (player: ChatPlayer) => void }) {
    const [query, setQuery] = useState('');
    const [results, setResults] = useState<ChatPlayer[] | null>(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    async function find(event: FormEvent) {
        event.preventDefault();
        if (!query.trim() || loading) return;
        setResults(null);
        setLoading(true);
        setError('');
        try {
            const response = await chatFetch(userId, `/api/chat/hraci?q=${encodeURIComponent(query.trim())}`);
            if (!response.ok) throw new Error();
            setResults(await response.json() as ChatPlayer[]);
        } catch {
            setError('Hráče se nepodařilo vyhledat.');
        } finally {
            setLoading(false);
        }
    }

    return (
        <Okno className={styles.search}>
            <form onSubmit={find}>
                <input aria-label="Hráč" placeholder="Jméno hráče" value={query} maxLength={40} onChange={(event) => setQuery(event.target.value)} />
                <Tlacitko type="submit" disabled={!query.trim() || loading}>Hledat</Tlacitko>
            </form>
            {error && <p role="status">{error}</p>}
            {results && (results.length ? (
                <ul>
                    {results.map((player) => (
                        <li key={player.id}><button type="button" onClick={() => onSelect(player)}>{player.jmeno}</button></li>
                    ))}
                </ul>
            ) : <p role="status">Žádný hráč nenalezen.</p>)}
        </Okno>
    );
}

function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]) {
    const messages = new Map(current.map((message) => [message.id, message]));
    for (const message of incoming) messages.set(message.id, message);
    return [...messages.values()].sort((a, b) => a.id - b.id);
}

function Conversation({ player, userId, active, onExpand, onMinimize, onClose }: {
    player: ChatWindow;
    userId: number;
    active: boolean;
    onExpand: () => void;
    onMinimize: () => void;
    onClose: () => void;
}) {
    const url = `/api/chat/${player.id}`;
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [before, setBefore] = useState<number | null>(null);
    const [loading, setLoading] = useState(true);
    const [historyFailed, setHistoryFailed] = useState(false);
    const [draft, setDraft] = useState('');
    const [sending, setSending] = useState(false);
    const [sendFailed, setSendFailed] = useState(false);
    const list = useRef<HTMLDivElement>(null);
    const scrollTarget = useRef<'bottom' | number | null>(null);

    async function fetchHistory(cursor: number | null, signal?: AbortSignal) {
        const response = await chatFetch(userId, cursor === null ? url : `${url}?before=${cursor}`, { signal });
        if (!response.ok) throw new Error();
        return await response.json() as ChatPage;
    }

    function applyPage(page: ChatPage) {
        setBefore(page.before);
        setMessages((current) => mergeMessages(current, page.messages));
        setHistoryFailed(false);
    }

    useEffect(() => {
        const controller = new AbortController();
        chatFetch(userId, url, { signal: controller.signal }).then(async (response) => {
            if (!response.ok) throw new Error();
            const page = await response.json() as ChatPage;
            if (!controller.signal.aborted) {
                scrollTarget.current = 'bottom';
                applyPage(page);
            }
        }).catch(() => {
            if (!controller.signal.aborted) setHistoryFailed(true);
        }).finally(() => {
            if (!controller.signal.aborted) setLoading(false);
        });
        return () => controller.abort();
    }, [url, userId]);

    useRealtimeEvent('ready', ({ historyReset }) => {
        if (historyReset) void load(null);
    });

    useRealtimeEvent('chat', (event) => {
        if (event.player.id !== player.id) return;
        const panel = list.current;
        if (!panel || panel.scrollHeight - panel.scrollTop - panel.clientHeight < 24) scrollTarget.current = 'bottom';
        setMessages((current) => mergeMessages(current, [event.message]));
    });

    useLayoutEffect(() => {
        const panel = list.current;
        if (!panel || scrollTarget.current === null || !panel.clientHeight) return;
        panel.scrollTop = scrollTarget.current === 'bottom'
            ? panel.scrollHeight : panel.scrollHeight - scrollTarget.current;
        scrollTarget.current = null;
    }, [messages, active, player.minimized]);

    async function load(cursor: number | null) {
        if (loading) return;
        setLoading(true);
        try {
            const page = await fetchHistory(cursor);
            const panel = list.current;
            if (panel) scrollTarget.current = cursor === null ? 'bottom' : panel.scrollHeight - panel.scrollTop;
            applyPage(page);
        } catch {
            setHistoryFailed(true);
        } finally {
            setLoading(false);
        }
    }

    async function send(event: FormEvent) {
        event.preventDefault();
        const text = draft.trim();
        if (!text || sending) return;
        setSending(true);
        setSendFailed(false);
        try {
            const response = await chatFetch(userId, url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text }),
            });
            if (!response.ok) throw new Error();
            const message = await response.json() as ChatMessage;
            scrollTarget.current = 'bottom';
            setMessages((current) => mergeMessages(current, [message]));
            setDraft((current) => current.trim() === text ? '' : current);
        } catch {
            setSendFailed(true);
        } finally {
            setSending(false);
        }
    }

    return (
        <section
            aria-label={`Konverzace s hráčem ${player.jmeno}`}
            className={`${styles.conversation} ${player.minimized ? styles.minimized : ''} ${active ? styles.active : ''}`}
        >
            <header className={styles.head}>
                <button type="button" className={styles.title} onClick={onExpand}>{player.jmeno}</button>
                <button type="button" aria-label="Minimalizovat konverzaci" onClick={onMinimize} hidden={player.minimized}>−</button>
                <button type="button" aria-label="Zavřít konverzaci" onClick={onClose}>×</button>
            </header>
            <div className={styles.body} hidden={player.minimized}>
                {before !== null && <button className={styles.older} type="button" onClick={() => void load(before)} disabled={loading}>Starší zprávy</button>}
                <div ref={list} className={styles.history} role="log" aria-label="Zprávy">
                    {historyFailed && <p role="status">
                        Historii se nepodařilo načíst. <button type="button" disabled={loading} onClick={() => void load(before)}>Zkusit znovu</button>
                    </p>}
                    {messages.map((message) => (
                        <div key={message.id} className={message.u1 === userId ? styles.own : styles.other}>
                            <span className={styles.author}>{message.u1 === userId ? 'Já' : player.jmeno}</span>
                            <span className={styles.message} title={timeFormat.format(message.time * 1000)}>{message.text}</span>
                        </div>
                    ))}
                </div>
                {sendFailed && <p className={styles.sendError} role="status">Zprávu se nepodařilo odeslat.</p>}
                <form className={styles.compose} onSubmit={send}>
                    <input aria-label="Zpráva" value={draft} maxLength={MAX_CHAT_LENGTH} onChange={(event) => setDraft(event.target.value)} />
                    <Tlacitko type="submit" disabled={!draft.trim() || sending}>Odeslat</Tlacitko>
                </form>
            </div>
        </section>
    );
}
