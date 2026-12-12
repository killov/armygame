import type { BlockPosition } from './mapBlocks';

export type ChatPlayer = {
    id: number;
    jmeno: string;
};

export type ChatMessage = {
    id: number;
    u1: number;
    u2: number;
    time: number;
    text: string;
};

export interface ChatPage {
    player: ChatPlayer;
    messages: ChatMessage[];
    before: number | null;
}

export interface RealtimeEvents {
    chat: { player: ChatPlayer; message: ChatMessage };
    akce_done: { text: string };
    mapa_refresh: { blocks: BlockPosition[] };
    ready: { historyReset: boolean };
}

export const MAX_CHAT_LENGTH = 1000;
export const CHAT_ACCOUNT_HEADER = 'X-Armygame-User';

export function matchesRealtimeAccount(expected: string | null, userId: number) {
    return expected === null || expected === String(userId);
}
