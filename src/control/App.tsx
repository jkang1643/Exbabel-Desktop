/**
 * Control Window Main App
 * 
 * Main UI for Exbabel Desktop with connection controls,
 * audio capture, TTS settings, and debug panel.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { ExbabelWsClient, WsStatus } from './ws/exbabelWsClient';
import { MicCapture } from './audio/micCapture';
import { CaptionEngineWrapper } from './engine/captionEngine';
import { TtsController } from './tts/ttsController';
import { ENV_CONFIGS, LANGUAGES } from '../shared/types';
import type { CaptionOverlayState, CommittedLine, TranslationEvent } from '../shared/types';

function App() {
    // Diagnostic logs
    useEffect(() => {
        const win = window as any;
        console.log('[App] Platform Diagnostics:', {
            isElectron: !!win.platform?.isElectron,
            hasCaptionAPI: !!win.captionAPI,
            userAgent: navigator.userAgent,
            location: window.location.href,
        });
    }, []);

    // Connection state
    const [apiKey, setApiKey] = useState(() => localStorage.getItem('exbabel_api_key') || '');
    const [environment, setEnvironment] = useState<'dev' | 'prod'>('dev');
    const [wsUrl, setWsUrl] = useState(ENV_CONFIGS.dev.wsUrl);
    const [sourceLang, setSourceLang] = useState('en');
    const [targetLang, setTargetLang] = useState('es');
    const [wsStatus, setWsStatus] = useState<WsStatus>('disconnected');

    // Audio state
    const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
    const [selectedDevice, setSelectedDevice] = useState<string>('');
    const [isListening, setIsListening] = useState(false);

    // TTS state
    const [ttsEnabled, setTtsEnabled] = useState(true);
    const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
    const [selectedVoice, setSelectedVoice] = useState<string>('');
    const [ttsRate, setTtsRate] = useState(1.0);

    // Debug state
    const [lastError, setLastError] = useState<string>('');
    const [lastSeqId, setLastSeqId] = useState<number | null>(null);
    const [partialCount, setPartialCount] = useState(0);
    const [chunkCount, setChunkCount] = useState(0);
    const [liveCaptionText, setLiveCaptionText] = useState<string>('');
    const [committedCaptions, setCommittedCaptions] = useState<string[]>([]);

    // Refs for controllers
    const wsClientRef = useRef<ExbabelWsClient | null>(null);
    const micCaptureRef = useRef<MicCapture | null>(null);
    const captionEngineRef = useRef<CaptionEngineWrapper | null>(null);
    const ttsControllerRef = useRef<TtsController | null>(null);

    // Initialize TTS controller
    useEffect(() => {
        ttsControllerRef.current = new TtsController();

        const loadVoices = () => {
            const v = ttsControllerRef.current?.getVoices() || [];
            console.log(`[App] Loading TTS voices... found ${v.length}`);
            if (v.length > 0) {
                // Truncate if there are crazy many voices (WSL/Linux issue)
                const truncatedVoices = v.slice(0, 100);
                console.log(`[App] Loading TTS voices... showing ${truncatedVoices.length} of ${v.length}`);
                setVoices(truncatedVoices);
                setSelectedVoice(prev => {
                    if (prev) return prev;
                    const defaultVoice = truncatedVoices.find(voice => voice.lang.startsWith('en')) || truncatedVoices[0];
                    ttsControllerRef.current?.setVoice(defaultVoice);
                    return defaultVoice.name;
                });
            }
        };

        // Initial load
        loadVoices();

        // Listen for changes
        speechSynthesis.addEventListener('voiceschanged', loadVoices);

        // Fallback polling for browsers/environments where voicescharged doesn't fire reliably
        const pollInterval = setInterval(() => {
            const v = ttsControllerRef.current?.getVoices() || [];
            if (v.length > 0) {
                loadVoices();
                clearInterval(pollInterval);
            }
        }, 1000);

        // Timeout fallback: stop polling after 10 seconds anyway
        const pollTimeout = setTimeout(() => clearInterval(pollInterval), 10000);

        return () => {
            speechSynthesis.removeEventListener('voiceschanged', loadVoices);
            clearInterval(pollInterval);
            clearTimeout(pollTimeout);
            ttsControllerRef.current?.stop();
        };
    }, []);

    // Load devices
    useEffect(() => {
        MicCapture.getDevices().then(d => {
            setDevices(d);
            if (d.length > 0) setSelectedDevice(d[0].deviceId);
        });
    }, []);

    // Update WS URL when environment changes
    useEffect(() => {
        setWsUrl(ENV_CONFIGS[environment].wsUrl);
    }, [environment]);

    // Save API key
    useEffect(() => {
        localStorage.setItem('exbabel_api_key', apiKey);
    }, [apiKey]);

    // Sync WebSocket status to caption engine
    useEffect(() => {
        if (captionEngineRef.current) {
            captionEngineRef.current.setStatus(wsStatus);
        }
    }, [wsStatus]);

    // Handle new committed lines for TTS
    const handleNewCommittedLines = useCallback((lines: CommittedLine[]) => {
        if (ttsEnabled && ttsControllerRef.current) {
            ttsControllerRef.current.enqueueAll(lines);
        }
    }, [ttsEnabled]);

    // Handle state update from caption engine
    const handleStateUpdate = useCallback((state: CaptionOverlayState) => {
        console.log('[App] Received state update from engine:', state);

        // Update local display state
        setLiveCaptionText(state.liveLine);
        setCommittedCaptions(state.committedLines.map(l => l.text));

        // Send to overlay via IPC (only works in Electron)
        if (window.captionAPI) {
            console.log('[App] Forwarding state to overlay via IPC. Status:', state.status);
            window.captionAPI.sendToOverlay(state);
        } else {
            console.warn('[App] window.captionAPI is missing! Skipping IPC send.');
        }
    }, []);

    // Handle translation events
    const handleTranslation = useCallback((event: TranslationEvent) => {
        console.log('[Translation Event]', event);
        setLastSeqId(event.seqId ?? null);
        if (event.isPartial) {
            setPartialCount(c => c + 1);
        }
        captionEngineRef.current?.ingest(event);
    }, []);

    // Connect to WebSocket
    const connect = useCallback(() => {
        if (!apiKey.trim()) {
            setLastError('API key is required');
            return;
        }

        // Create caption engine
        captionEngineRef.current = new CaptionEngineWrapper(
            targetLang,
            sourceLang,
            {
                onStateUpdate: handleStateUpdate,
                onNewCommittedLines: handleNewCommittedLines,
                onError: (err) => setLastError(err.message),
            }
        );

        // Create WS client
        wsClientRef.current = new ExbabelWsClient({
            onStatusChange: setWsStatus,
            onTranslation: handleTranslation,
            onError: setLastError,
            onInfo: (msg) => console.log('Info:', msg),
        });

        wsClientRef.current.connect(wsUrl, apiKey, sourceLang, targetLang);
        setLastError('');
        setPartialCount(0);
        setChunkCount(0);
        ttsControllerRef.current?.clearHistory();
    }, [apiKey, wsUrl, sourceLang, targetLang, handleStateUpdate, handleNewCommittedLines, handleTranslation]);

    // Disconnect
    const disconnect = useCallback(() => {
        stopListening();
        wsClientRef.current?.disconnect();
        captionEngineRef.current?.reset();
    }, []);

    // Start listening
    const startListening = useCallback(async () => {
        if (!wsClientRef.current?.isConnected()) return;

        micCaptureRef.current = new MicCapture({
            onAudioChunk: (base64) => {
                wsClientRef.current?.sendAudio(base64);
                setChunkCount(c => c + 1);
            },
            onError: setLastError,
        });

        try {
            await micCaptureRef.current.start(selectedDevice || undefined);
            setIsListening(true);
            captionEngineRef.current?.setListening(true);
        } catch {
            setLastError('Failed to start microphone');
        }
    }, [selectedDevice]);

    // Stop listening
    const stopListening = useCallback(() => {
        micCaptureRef.current?.stop();
        wsClientRef.current?.sendAudioEnd();
        setIsListening(false);
        captionEngineRef.current?.setListening(false);
    }, []);

    // Handle TTS toggle
    const handleTtsToggle = useCallback(() => {
        const newValue = !ttsEnabled;
        setTtsEnabled(newValue);
        ttsControllerRef.current?.setEnabled(newValue);
    }, [ttsEnabled]);

    // Handle voice change
    const handleVoiceChange = useCallback((voiceName: string) => {
        setSelectedVoice(voiceName);
        const voice = voices.find(v => v.name === voiceName) || null;
        ttsControllerRef.current?.setVoice(voice);
    }, [voices]);

    // Handle rate change
    const handleRateChange = useCallback((rate: number) => {
        setTtsRate(rate);
        ttsControllerRef.current?.setRate(rate);
    }, []);

    const isConnected = wsStatus === 'connected';
    const isConnecting = wsStatus === 'connecting';

    return (
        <div className="app">
            <header className="header">
                <h1>Exbabel Desktop</h1>
                <p className="subtitle">Real-time translation with live captions</p>

                {!(window as any).captionAPI && (
                    <div style={{
                        marginTop: '16px',
                        padding: '12px',
                        background: '#ef444422',
                        border: '1px solid #ef4444',
                        borderRadius: '6px',
                        color: '#fca5a5',
                        fontSize: '13px'
                    }}>
                        ⚠️ <strong>Electron API Missing:</strong> You are likely viewing this in a browser tab. Overlay features only work when running the desktop app.
                    </div>
                )}
            </header>

            {lastError && (
                <div className="error-message">{lastError}</div>
            )}

            {/* Connection Settings */}
            <section className="card">
                <h2 className="card-title">Connection</h2>

                <div className="form-group">
                    <label>API Key</label>
                    <input
                        type="password"
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder="Enter your API key"
                        disabled={isConnected || isConnecting}
                    />
                </div>

                <div className="form-row">
                    <div className="form-group">
                        <label>Environment</label>
                        <select
                            value={environment}
                            onChange={(e) => setEnvironment(e.target.value as 'dev' | 'prod')}
                            disabled={isConnected || isConnecting}
                        >
                            <option value="dev">Development</option>
                            <option value="prod">Production</option>
                        </select>
                    </div>
                    <div className="form-group">
                        <label>WebSocket URL</label>
                        <input
                            type="text"
                            value={wsUrl}
                            onChange={(e) => setWsUrl(e.target.value)}
                            disabled={isConnected || isConnecting}
                        />
                    </div>
                </div>

                <div className="form-row">
                    <div className="form-group">
                        <label>Source Language</label>
                        <select
                            value={sourceLang}
                            onChange={(e) => setSourceLang(e.target.value)}
                            disabled={isConnected || isConnecting}
                        >
                            {LANGUAGES.map(lang => (
                                <option key={lang.code} value={lang.code}>{lang.name}</option>
                            ))}
                        </select>
                    </div>
                    <div className="form-group">
                        <label>Target Language</label>
                        <select
                            value={targetLang}
                            onChange={(e) => setTargetLang(e.target.value)}
                            disabled={isConnected || isConnecting}
                        >
                            {LANGUAGES.map(lang => (
                                <option key={lang.code} value={lang.code}>{lang.name}</option>
                            ))}
                        </select>
                    </div>
                </div>

                <div className="button-row">
                    {!isConnected && !isConnecting ? (
                        <button className="btn-primary" onClick={connect}>
                            Connect
                        </button>
                    ) : (
                        <button className="btn-danger" onClick={disconnect}>
                            Disconnect
                        </button>
                    )}
                    <span className={`status-indicator status-${wsStatus}`}>
                        <span className="status-dot"></span>
                        {wsStatus.charAt(0).toUpperCase() + wsStatus.slice(1)}
                    </span>
                </div>
            </section>

            {/* Audio Settings */}
            <section className="card">
                <h2 className="card-title">Audio Capture</h2>

                <div className="form-group">
                    <label>Microphone</label>
                    <select
                        value={selectedDevice}
                        onChange={(e) => setSelectedDevice(e.target.value)}
                        disabled={isListening}
                    >
                        {devices.map(device => (
                            <option key={device.deviceId} value={device.deviceId}>
                                {device.label || `Microphone ${device.deviceId.slice(0, 8)}`}
                            </option>
                        ))}
                    </select>
                </div>

                <div className="button-row">
                    {!isListening ? (
                        <button
                            className="btn-success"
                            onClick={startListening}
                            disabled={!isConnected}
                        >
                            Start Listening
                        </button>
                    ) : (
                        <button className="btn-danger" onClick={stopListening}>
                            Stop Listening
                        </button>
                    )}
                </div>
            </section>

            {/* TTS Settings */}
            <section className="card">
                <h2 className="card-title">Text-to-Speech</h2>

                <div className="form-group">
                    <div className="toggle-container">
                        <div
                            className={`toggle ${ttsEnabled ? 'active' : ''}`}
                            onClick={handleTtsToggle}
                        />
                        <span className="toggle-label">Enable TTS</span>
                    </div>
                </div>

                <div className="form-row">
                    <div className="form-group">
                        <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            Voice
                            <button
                                onClick={() => {
                                    speechSynthesis.getVoices();
                                    const v = ttsControllerRef.current?.getVoices() || [];
                                    const truncated = v.slice(0, 100);
                                    console.log('[App] Manual refresh voices:', v.length, 'keeping:', truncated.length);
                                    if (v.length > 0) setVoices(truncated);
                                }}
                                style={{
                                    padding: '2px 8px',
                                    fontSize: '10px',
                                    background: '#334155',
                                    border: 'none',
                                    borderRadius: '4px',
                                    color: '#e2e8f0',
                                    cursor: 'pointer'
                                }}
                            >
                                ↻ Refresh ({voices.length >= 100 ? '100+' : voices.length})
                            </button>
                        </label>
                        <select
                            value={selectedVoice}
                            onChange={(e) => handleVoiceChange(e.target.value)}
                            disabled={!ttsEnabled}
                        >
                            {voices.map(voice => (
                                <option key={voice.name} value={voice.name}>
                                    {voice.name} ({voice.lang})
                                </option>
                            ))}
                        </select>
                    </div>
                    <div className="form-group">
                        <label>Speed: {ttsRate.toFixed(1)}x</label>
                        <input
                            type="range"
                            min="0.5"
                            max="2"
                            step="0.1"
                            value={ttsRate}
                            onChange={(e) => handleRateChange(parseFloat(e.target.value))}
                            disabled={!ttsEnabled}
                        />
                    </div>
                </div>
            </section>

            {/* Caption Preview (for debugging) */}
            {(liveCaptionText || committedCaptions.length > 0) && (
                <section className="card">
                    <h2 className="card-title">Caption Preview</h2>
                    <div style={{ padding: '12px', background: 'rgba(0,0,0,0.3)', borderRadius: '8px' }}>
                        {committedCaptions.slice(-3).map((text, i) => (
                            <div key={i} style={{ color: '#94a3b8', fontSize: '14px', marginBottom: '4px' }}>
                                {text}
                            </div>
                        ))}
                        <div style={{ color: '#f1f5f9', fontSize: '18px', fontWeight: '500', marginTop: '8px' }}>
                            {liveCaptionText || '(waiting for speech...)'}
                        </div>
                    </div>
                </section>
            )}

            {/* Debug Panel */}
            <section className="card">
                <h2 className="card-title">Debug</h2>
                <div className="debug-panel">
                    <div className="debug-row">
                        <span className="debug-label">WebSocket Status</span>
                        <span className="debug-value">{wsStatus}</span>
                    </div>
                    <div className="debug-row">
                        <span className="debug-label">Last SeqId</span>
                        <span className="debug-value">{lastSeqId ?? '-'}</span>
                    </div>
                    <div className="debug-row">
                        <span className="debug-label">Partial Count</span>
                        <span className="debug-value">{partialCount}</span>
                    </div>
                    <div className="debug-row">
                        <span className="debug-label">Audio Chunks Sent</span>
                        <span className="debug-value">{chunkCount}</span>
                    </div>
                    <div className="debug-row">
                        <span className="debug-label">Last Error</span>
                        <span className={`debug-value ${lastError ? 'error' : ''}`}>
                            {lastError || 'None'}
                        </span>
                    </div>
                </div>
            </section>
        </div>
    );
}

export default App;
