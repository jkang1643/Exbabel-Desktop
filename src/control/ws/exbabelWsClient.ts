/**
 * Exbabel WebSocket Client
 * 
 * Handles connection to the Exbabel translation backend.
 */

import type { WsOutgoingMessage, TranslationEvent, ErrorEvent } from '../../shared/types';

export type WsStatus = 'disconnected' | 'connecting' | 'connected';

export interface WsClientCallbacks {
    onStatusChange: (status: WsStatus) => void;
    onTranslation: (event: TranslationEvent) => void;
    onError: (error: string) => void;
    onInfo?: (message: string) => void;
}

export class ExbabelWsClient {
    private ws: WebSocket | null = null;
    private callbacks: WsClientCallbacks;
    private chunkIndex = 0;

    constructor(callbacks: WsClientCallbacks) {
        this.callbacks = callbacks;
    }

    /**
     * Connect to the Exbabel WebSocket server
     */
    connect(baseUrl: string, apiKey: string, sourceLang: string, targetLang: string): void {
        if (this.ws) {
            this.disconnect();
        }

        const url = `${baseUrl}?apiKey=${encodeURIComponent(apiKey)}`;

        this.callbacks.onStatusChange('connecting');
        this.ws = new WebSocket(url);
        this.chunkIndex = 0;

        this.ws.onopen = () => {
            this.callbacks.onStatusChange('connected');
            // Send init message immediately on connect
            this.send({
                type: 'init',
                sourceLang,
                targetLang,
            });
        };

        this.ws.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                this.handleMessage(data);
            } catch (e) {
                console.error('Failed to parse WS message:', e);
            }
        };

        this.ws.onerror = (event) => {
            console.error('WebSocket error:', event);
            this.callbacks.onError('WebSocket connection error');
        };

        this.ws.onclose = (event) => {
            console.log('WebSocket closed:', event.code, event.reason);
            this.callbacks.onStatusChange('disconnected');
            this.ws = null;
        };
    }

    /**
     * Handle incoming WebSocket messages
     */
    private handleMessage(data: Record<string, unknown>): void {
        const type = data.type as string;

        switch (type) {
            case 'translation':
                this.callbacks.onTranslation(data as unknown as TranslationEvent);
                break;
            case 'error':
                this.callbacks.onError((data as unknown as ErrorEvent).message);
                break;
            case 'info':
                this.callbacks.onInfo?.(data.message as string);
                break;
            case 'session_ready':
            case 'session_joined':
                // Informational, no action needed
                break;
            default:
                console.log('Unhandled message type:', type, data);
        }
    }

    /**
     * Send audio chunk as base64 encoded data
     */
    sendAudio(base64Data: string): void {
        if (!this.isConnected()) return;

        this.send({
            type: 'audio',
            data: base64Data,
            chunkIndex: this.chunkIndex++,
            clientTimestamp: Date.now(),
        });
    }

    /**
     * Send audio_end message to signal stop
     */
    sendAudioEnd(): void {
        if (!this.isConnected()) return;

        this.send({ type: 'audio_end' });
        this.chunkIndex = 0;
    }

    /**
     * Disconnect from WebSocket server
     */
    disconnect(): void {
        if (this.ws) {
            this.ws.close(1000, 'Client disconnect');
            this.ws = null;
        }
        this.callbacks.onStatusChange('disconnected');
    }

    /**
     * Check if connected
     */
    isConnected(): boolean {
        return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
    }

    /**
     * Get current chunk index
     */
    getChunkIndex(): number {
        return this.chunkIndex;
    }

    /**
     * Send a message
     */
    private send(message: WsOutgoingMessage): void {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify(message));
        }
    }
}
