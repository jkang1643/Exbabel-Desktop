/**
 * Caption Engine Wrapper
 * 
 * Wraps @jkang1643/caption-engine for use in Electron control window.
 * Handles state updates and IPC communication with overlay.
 */

import { CaptionClientEngine, SentenceSegmenter } from '@jkang1643/caption-engine';
import type { CaptionViewModel, TranslationEvent, CommittedEntry } from '@jkang1643/caption-engine';
import type { CaptionOverlayState, CommittedLine } from '../../shared/types';

export interface CaptionEngineCallbacks {
    onStateUpdate: (state: CaptionOverlayState) => void;
    onNewCommittedLines: (lines: CommittedLine[]) => void;
    onError: (error: Error) => void;
}

export class CaptionEngineWrapper {
    private engine: CaptionClientEngine;
    private callbacks: CaptionEngineCallbacks;
    private lastCommittedLength = 0;
    private isListening = false;
    private status: 'disconnected' | 'connecting' | 'connected' = 'disconnected';

    constructor(
        targetLang: string,
        sourceLang: string,
        callbacks: CaptionEngineCallbacks
    ) {
        this.callbacks = callbacks;

        // Create sentence segmenter
        const segmenter = new SentenceSegmenter({
            language: targetLang,
            minSentenceLength: 10,
        });

        // Create caption engine
        this.engine = new CaptionClientEngine({
            segmenter,
            lang: targetLang,
            sourceLang,
            maxHistory: 50,
            debug: false,
        });

        // Listen for state updates
        this.engine.on('state', (state: CaptionViewModel) => {
            this.handleStateUpdate(state);
        });

        this.engine.on('error', (error: Error) => {
            this.callbacks.onError(error);
        });
    }

    /**
     * Ingest a translation event from WebSocket
     */
    ingest(event: TranslationEvent): void {
        this.engine.ingest(event);
    }

    /**
     * Set listening state (for UI indicator)
     */
    setListening(listening: boolean): void {
        this.isListening = listening;
        // Trigger a state update to reflect listening change
        const state = this.engine.getState();
        this.emitOverlayState(state);
    }

    /**
     * Update connection status
     */
    setStatus(status: 'disconnected' | 'connecting' | 'connected'): void {
        this.status = status;
        // Trigger a state update to reflect status change
        const state = this.engine.getState();
        this.emitOverlayState(state);
    }

    /**
     * Reset the engine state
     */
    reset(): void {
        this.engine.reset();
        this.lastCommittedLength = 0;
    }

    /**
     * Update target language
     */
    setLang(lang: string): void {
        this.engine.setLang(lang);
    }

    /**
     * Get current state
     */
    getState(): CaptionViewModel {
        return this.engine.getState();
    }

    /**
     * Handle state update from engine
     */
    private handleStateUpdate(state: CaptionViewModel): void {
        // Detect newly committed lines
        const committedLines = state.committedLines;
        if (committedLines.length > this.lastCommittedLength) {
            const newLines = committedLines.slice(this.lastCommittedLength);
            const mappedNewLines = newLines.map(this.mapCommittedEntry);
            this.callbacks.onNewCommittedLines(mappedNewLines);
            this.lastCommittedLength = committedLines.length;
        }

        // Emit state to overlay
        this.emitOverlayState(state);
    }

    /**
     * Emit state to overlay via IPC
     */
    private emitOverlayState(state: CaptionViewModel): void {
        // Only send last 3 committed lines to overlay for display
        const last3 = state.committedLines.slice(-3).map(this.mapCommittedEntry);

        const overlayState: CaptionOverlayState = {
            liveLine: state.liveLine,
            liveOriginal: state.liveOriginal,
            committedLines: last3,
            status: this.status,
            isListening: this.isListening,
        };

        this.callbacks.onStateUpdate(overlayState);
    }

    /**
     * Map CommittedEntry to CommittedLine
     */
    private mapCommittedEntry = (entry: CommittedEntry): CommittedLine => ({
        text: entry.text,
        original: entry.original,
        seqId: entry.seqId,
        timestamp: entry.timestamp,
    });
}
