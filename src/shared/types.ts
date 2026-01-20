/**
 * Shared types for Exbabel Desktop
 */

// Caption state sent from control to overlay via IPC
export interface CaptionOverlayState {
    liveLine: string;
    liveOriginal: string;
    committedLines: CommittedLine[];
    status: 'disconnected' | 'connecting' | 'connected';
    isListening: boolean;
}

export interface CommittedLine {
    text: string;
    original?: string;
    seqId?: number;
    timestamp: number;
}

// WebSocket message types
export interface WsInitMessage {
    type: 'init';
    sourceLang: string;
    targetLang: string;
}

export interface WsAudioMessage {
    type: 'audio';
    data: string; // base64
    chunkIndex: number;
    clientTimestamp: number;
}

export interface WsAudioEndMessage {
    type: 'audio_end';
}

export type WsOutgoingMessage = WsInitMessage | WsAudioMessage | WsAudioEndMessage;

// Incoming translation event (matches caption-engine types)
export interface TranslationEvent {
    type: 'translation';
    seqId?: number;
    isPartial: boolean;
    originalText?: string;
    translatedText?: string;
    correctedText?: string;
    sourceLang?: string;
    targetLang?: string;
    timestamp?: number;
}

export interface ErrorEvent {
    type: 'error';
    message: string;
    code?: string;
}

export interface InfoEvent {
    type: 'info';
    message: string;
}

export type WsIncomingMessage = TranslationEvent | ErrorEvent | InfoEvent;

// Window API types
export interface CaptionAPI {
    sendToOverlay: (state: CaptionOverlayState) => void;
    onCaptionState: (callback: (state: CaptionOverlayState) => void) => () => void;
}

export interface WindowAPI {
    toggleClickThrough: (enabled: boolean) => void;
    getClickThrough: () => Promise<boolean>;
    onClickThroughChanged: (callback: (enabled: boolean) => void) => () => void;
}

// Extend Window interface
declare global {
    interface Window {
        captionAPI: CaptionAPI;
        windowAPI: WindowAPI;
        platform: { isElectron: boolean };
    }
}

// Environment config
export interface EnvConfig {
    name: string;
    wsUrl: string;
}

export const ENV_CONFIGS: Record<string, EnvConfig> = {
    dev: {
        name: 'Development',
        wsUrl: 'ws://localhost:3001/api/translate',
    },
    prod: {
        name: 'Production',
        wsUrl: 'wss://api.exbabel.com/api/translate',
    },
};

// Language options
export const LANGUAGES = [
    { code: 'en', name: 'English' },
    { code: 'es', name: 'Spanish' },
    { code: 'fr', name: 'French' },
    { code: 'de', name: 'German' },
    { code: 'it', name: 'Italian' },
    { code: 'pt', name: 'Portuguese' },
    { code: 'zh', name: 'Chinese' },
    { code: 'ja', name: 'Japanese' },
    { code: 'ko', name: 'Korean' },
    { code: 'ru', name: 'Russian' },
    { code: 'ar', name: 'Arabic' },
];
