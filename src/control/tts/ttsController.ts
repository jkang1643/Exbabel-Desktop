/**
 * TTS Controller using Web Speech API
 * 
 * Manages text-to-speech queue for committed caption lines.
 * Deduplicates by seqId/text fingerprint.
 */

import type { CommittedLine } from '../../shared/types';

export interface TtsSettings {
    enabled: boolean;
    voice: SpeechSynthesisVoice | null;
    rate: number;
    volume: number;
}

export class TtsController {
    private queue: CommittedLine[] = [];
    private spokenKeys = new Set<string>();
    private isSpeaking = false;
    private settings: TtsSettings = {
        enabled: true,
        voice: null,
        rate: 1.0,
        volume: 1.0,
    };

    constructor() {
        // Initialize with default voice when available
        if ('speechSynthesis' in window) {
            // Cancel any pending speech to ensure clean state
            speechSynthesis.cancel();

            const updateVoices = () => {
                const voices = speechSynthesis.getVoices();
                console.log(`[TtsController] Voices loaded: ${voices.length}`);
                if (voices.length > 0 && !this.settings.voice) {
                    // Try to find a good default voice (prefer English)
                    const englishVoice = voices.find(v => v.lang.startsWith('en'));
                    this.settings.voice = englishVoice || voices[0];
                    console.log(`[TtsController] Default voice set: ${this.settings.voice.name}`);
                }
            };

            speechSynthesis.addEventListener('voiceschanged', updateVoices);
            // Trigger initial load
            updateVoices();
        }
    }

    /**
     * Enqueue a committed line for speaking
     */
    enqueue(line: CommittedLine): void {
        if (!this.settings.enabled || !line.text.trim()) return;

        // Create dedup key
        const key = this.createKey(line);
        if (this.spokenKeys.has(key)) {
            return; // Already spoken
        }
        this.spokenKeys.add(key);

        this.queue.push(line);
        this.playNext();
    }

    /**
     * Enqueue multiple lines
     */
    enqueueAll(lines: CommittedLine[]): void {
        lines.forEach(line => this.enqueue(line));
    }

    /**
     * Stop current speech and clear queue
     */
    stop(): void {
        if ('speechSynthesis' in window) {
            speechSynthesis.cancel();
        }
        this.queue = [];
        this.isSpeaking = false;
    }

    /**
     * Enable or disable TTS
     */
    setEnabled(enabled: boolean): void {
        this.settings.enabled = enabled;
        if (!enabled) {
            this.stop();
        }
    }

    /**
     * Set the voice to use
     */
    setVoice(voice: SpeechSynthesisVoice | null): void {
        this.settings.voice = voice;
    }

    /**
     * Set speech rate (0.1 to 10)
     */
    setRate(rate: number): void {
        this.settings.rate = Math.max(0.1, Math.min(10, rate));
    }

    /**
     * Set volume (0 to 1)
     */
    setVolume(volume: number): void {
        this.settings.volume = Math.max(0, Math.min(1, volume));
    }

    /**
     * Get current settings
     */
    getSettings(): TtsSettings {
        return { ...this.settings };
    }

    /**
     * Get available voices
     */
    getVoices(): SpeechSynthesisVoice[] {
        if (!('speechSynthesis' in window)) return [];
        return speechSynthesis.getVoices();
    }

    /**
     * Check if currently speaking
     */
    isBusy(): boolean {
        return this.isSpeaking;
    }

    /**
     * Get queue length
     */
    getQueueLength(): number {
        return this.queue.length;
    }

    /**
     * Clear dedup history (for new session)
     */
    clearHistory(): void {
        this.spokenKeys.clear();
    }

    /**
     * Play next item in queue
     */
    private playNext(): void {
        if (this.isSpeaking || this.queue.length === 0 || !this.settings.enabled) {
            return;
        }

        if (!('speechSynthesis' in window)) {
            console.warn('Speech synthesis not supported');
            return;
        }

        const line = this.queue.shift();
        if (!line) return;

        this.isSpeaking = true;

        const utterance = new SpeechSynthesisUtterance(line.text);
        utterance.rate = this.settings.rate;
        utterance.volume = this.settings.volume;

        if (this.settings.voice) {
            utterance.voice = this.settings.voice;
        }

        utterance.onend = () => {
            this.isSpeaking = false;
            this.playNext();
        };

        utterance.onerror = (event) => {
            console.error('TTS error:', event.error);
            this.isSpeaking = false;
            this.playNext();
        };

        speechSynthesis.speak(utterance);
    }

    /**
     * Create dedup key for a line
     */
    private createKey(line: CommittedLine): string {
        const normalizedText = line.text.toLowerCase().trim();
        return `${line.seqId ?? 'no-seq'}|${normalizedText}`;
    }
}
