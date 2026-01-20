/**
 * Overlay Window Component
 * 
 * Displays live captions with transparent, always-on-top overlay.
 * Receives state via IPC from control window.
 */

import { useState, useEffect, useCallback } from 'react';
import type { CaptionOverlayState, CommittedLine } from '../shared/types';

function Overlay() {
    // Diagnostic logs
    useEffect(() => {
        console.log('[Overlay] Platform Diagnostics:', {
            isElectron: !!window.platform?.isElectron,
            hasCaptionAPI: !!window.captionAPI,
            userAgent: navigator.userAgent,
            location: window.location.href,
        });
    }, []);

    const [state, setState] = useState<CaptionOverlayState>({
        liveLine: '',
        liveOriginal: '',
        committedLines: [],
        status: 'disconnected',
        isListening: false,
    });
    const [clickThrough, setClickThrough] = useState(false);

    // Listen for caption state updates from control window
    useEffect(() => {
        const win = window as any;
        if (!win.captionAPI) {
            console.error('[Overlay] window.captionAPI is MISSING! Preload script might have failed to load.');
            return;
        }

        console.log('[Overlay] window.captionAPI found, attaching listener...');
        const cleanup = win.captionAPI.onCaptionState((newState: CaptionOverlayState) => {
            console.log('[Overlay] Received state update:', newState);
            setState(newState);
        });

        // Get initial click-through state
        win.windowAPI?.getClickThrough().then(setClickThrough);

        // Listen for click-through changes
        const clickThroughCleanup = win.windowAPI?.onClickThroughChanged(setClickThrough);

        return () => {
            cleanup?.();
            clickThroughCleanup?.();
        };
    }, []);

    // Toggle click-through mode
    const toggleClickThrough = useCallback(() => {
        const win = window as any;
        const newValue = !clickThrough;
        setClickThrough(newValue);
        win.windowAPI?.toggleClickThrough(newValue);
    }, [clickThrough]);

    const { liveLine, committedLines, status, isListening } = state;
    const displayLines = committedLines.slice(-3);

    // Status indicator class
    const statusClass = status === 'connected'
        ? (isListening ? '' : 'listening-indicator')
        : status === 'connecting'
            ? 'connecting'
            : 'disconnected';

    // Status text
    const statusText = status === 'connected'
        ? (isListening ? 'Listening...' : 'Connected')
        : status === 'connecting'
            ? 'Connecting...'
            : 'Disconnected';

    return (
        <div className={`overlay-container ${clickThrough ? 'click-through' : ''}`}>
            <div className="drag-handle" />

            <div className="caption-area">
                {/* History lines */}
                <div className="history-lines">
                    {displayLines.map((line: CommittedLine, index: number) => (
                        <div key={`${line.seqId ?? index}-${line.timestamp}`} className="history-line">
                            {line.text}
                        </div>
                    ))}
                </div>

                {/* Live line */}
                <div className={`live-line ${!liveLine ? 'empty' : ''}`}>
                    {liveLine || (isListening ? 'Listening...' : 'Waiting for speech...')}
                </div>

                {/* Status bar */}
                <div className="status-bar">
                    <div className={`listening-indicator ${statusClass}`}>
                        <span className="listening-dot" />
                        <span>{statusText}</span>
                    </div>

                    <button
                        className={`toggle-btn ${clickThrough ? 'active' : ''}`}
                        onClick={toggleClickThrough}
                    >
                        {clickThrough ? 'Click-through ON' : 'Click-through OFF'}
                    </button>
                </div>
            </div>
        </div>
    );
}

export default Overlay;
