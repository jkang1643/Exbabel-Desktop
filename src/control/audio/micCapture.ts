/**
 * Microphone Capture Module
 * 
 * Captures audio from microphone, converts to PCM 16-bit mono 16kHz,
 * and provides base64-encoded chunks for WebSocket transmission.
 */

export interface MicCaptureCallbacks {
    onAudioChunk: (base64Data: string) => void;
    onError: (error: string) => void;
}

export class MicCapture {
    private audioContext: AudioContext | null = null;
    private mediaStream: MediaStream | null = null;
    private processor: ScriptProcessorNode | null = null;
    private sourceNode: MediaStreamAudioSourceNode | null = null;
    private callbacks: MicCaptureCallbacks;

    // Target format: 16kHz mono PCM 16-bit
    private readonly TARGET_SAMPLE_RATE = 16000;
    private readonly CHUNK_DURATION_MS = 100;
    private readonly SAMPLES_PER_CHUNK = this.TARGET_SAMPLE_RATE * (this.CHUNK_DURATION_MS / 1000);

    // Buffer for accumulating samples
    private sampleBuffer: Float32Array[] = [];
    private totalSamples = 0;

    constructor(callbacks: MicCaptureCallbacks) {
        this.callbacks = callbacks;
    }

    /**
     * Start capturing audio from the specified device
     */
    async start(deviceId?: string): Promise<void> {
        try {
            // Request microphone access
            const constraints: MediaStreamConstraints = {
                audio: {
                    deviceId: deviceId ? { exact: deviceId } : undefined,
                    sampleRate: this.TARGET_SAMPLE_RATE,
                    channelCount: 1,
                    echoCancellation: true,
                    noiseSuppression: true,
                },
            };

            this.mediaStream = await navigator.mediaDevices.getUserMedia(constraints);

            // Create audio context - try to use 16kHz, fall back to default
            try {
                this.audioContext = new AudioContext({ sampleRate: this.TARGET_SAMPLE_RATE });
            } catch {
                this.audioContext = new AudioContext();
            }

            // Create source from media stream
            this.sourceNode = this.audioContext.createMediaStreamSource(this.mediaStream);

            // Create script processor for capturing samples
            // Buffer size: 4096 gives us ~85ms at 48kHz, ~256ms at 16kHz
            const bufferSize = 4096;
            this.processor = this.audioContext.createScriptProcessor(bufferSize, 1, 1);

            this.processor.onaudioprocess = (event) => {
                const inputData = event.inputBuffer.getChannelData(0);
                this.processAudioData(inputData);
            };

            // Connect nodes
            this.sourceNode.connect(this.processor);
            this.processor.connect(this.audioContext.destination);

        } catch (error) {
            const message = error instanceof Error ? error.message : 'Failed to access microphone';
            this.callbacks.onError(message);
            throw error;
        }
    }

    /**
     * Stop capturing audio
     */
    stop(): void {
        if (this.processor) {
            this.processor.disconnect();
            this.processor = null;
        }

        if (this.sourceNode) {
            this.sourceNode.disconnect();
            this.sourceNode = null;
        }

        if (this.mediaStream) {
            this.mediaStream.getTracks().forEach(track => track.stop());
            this.mediaStream = null;
        }

        if (this.audioContext) {
            this.audioContext.close();
            this.audioContext = null;
        }

        this.sampleBuffer = [];
        this.totalSamples = 0;
    }

    /**
     * Process incoming audio data
     */
    private processAudioData(inputData: Float32Array): void {
        const actualSampleRate = this.audioContext?.sampleRate ?? 48000;

        // Resample to 16kHz if necessary
        let samples: Float32Array;
        if (actualSampleRate !== this.TARGET_SAMPLE_RATE) {
            samples = this.resample(inputData, actualSampleRate, this.TARGET_SAMPLE_RATE);
        } else {
            samples = new Float32Array(inputData);
        }

        // Add to buffer
        this.sampleBuffer.push(samples);
        this.totalSamples += samples.length;

        // When we have enough samples, emit a chunk
        while (this.totalSamples >= this.SAMPLES_PER_CHUNK) {
            const chunk = this.extractChunk();
            const base64 = this.convertToBase64PCM16(chunk);
            this.callbacks.onAudioChunk(base64);
        }
    }

    /**
     * Extract SAMPLES_PER_CHUNK samples from buffer
     */
    private extractChunk(): Float32Array {
        const chunk = new Float32Array(this.SAMPLES_PER_CHUNK);
        let offset = 0;

        while (offset < this.SAMPLES_PER_CHUNK && this.sampleBuffer.length > 0) {
            const buffer = this.sampleBuffer[0];
            const needed = this.SAMPLES_PER_CHUNK - offset;

            if (buffer.length <= needed) {
                // Use entire buffer
                chunk.set(buffer, offset);
                offset += buffer.length;
                this.sampleBuffer.shift();
            } else {
                // Use part of buffer
                chunk.set(buffer.subarray(0, needed), offset);
                this.sampleBuffer[0] = buffer.subarray(needed);
                offset += needed;
            }
        }

        this.totalSamples -= this.SAMPLES_PER_CHUNK;
        return chunk;
    }

    /**
     * Simple linear interpolation resampling
     */
    private resample(input: Float32Array, fromRate: number, toRate: number): Float32Array {
        const ratio = fromRate / toRate;
        const outputLength = Math.floor(input.length / ratio);
        const output = new Float32Array(outputLength);

        for (let i = 0; i < outputLength; i++) {
            const srcIndex = i * ratio;
            const srcIndexFloor = Math.floor(srcIndex);
            const srcIndexCeil = Math.min(srcIndexFloor + 1, input.length - 1);
            const t = srcIndex - srcIndexFloor;
            output[i] = input[srcIndexFloor] * (1 - t) + input[srcIndexCeil] * t;
        }

        return output;
    }

    /**
     * Convert Float32Array to base64-encoded PCM 16-bit little-endian
     */
    private convertToBase64PCM16(samples: Float32Array): string {
        const buffer = new ArrayBuffer(samples.length * 2);
        const view = new DataView(buffer);

        for (let i = 0; i < samples.length; i++) {
            // Clamp to [-1, 1]
            const s = Math.max(-1, Math.min(1, samples[i]));
            // Convert to 16-bit signed integer
            const int16 = s < 0 ? s * 0x8000 : s * 0x7FFF;
            view.setInt16(i * 2, int16, true); // little-endian
        }

        // Convert to base64
        const bytes = new Uint8Array(buffer);
        let binary = '';
        for (let i = 0; i < bytes.length; i++) {
            binary += String.fromCharCode(bytes[i]);
        }
        return btoa(binary);
    }

    /**
     * Get list of available audio input devices
     */
    static async getDevices(): Promise<MediaDeviceInfo[]> {
        try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            return devices.filter(device => device.kind === 'audioinput');
        } catch (error) {
            console.error('Failed to enumerate devices:', error);
            return [];
        }
    }
}
