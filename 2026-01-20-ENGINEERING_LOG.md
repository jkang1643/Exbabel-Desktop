# Exbabel Desktop Engineering Documentation

This document tracks the technical evolution, architecture, and bug fixes for the Exbabel Desktop application.

## Core Features

基于 [README.md](file:///wsl.localhost/Ubuntu/home/jkang1643/projects/Exbabel-Desktop/README.md) 的功能列表：

- **Real-time Transcription & Translation**: Uses WebSocket connection to stream audio to the Exbabel backend.
- **Caption Overlay**: A transparent, always-on-top window for displaying translation partials and committed history.
- **Control Interface**: Comprehensive dashboard for API key management, environment toggling (Dev/Prod), and hardware (mic/speaker) selection.
- **Text-to-Speech (TTS)**: Automatic playback of committed translation lines using the browser's Web Speech API.
- **Click-through Mode**: Allows the overlay window to handle mouse transparency, facilitating placement over other applications.

## Technical Architecture

The application follows a standard Electron + Vite + React structure:

- **Main Process (`electron/main.ts`)**: Manages the lifecycle of the Control and Overlay windows and handles IPC routing.
- **Preload Script (`electron/preload.ts`)**: Bridges Electron APIs (IPC) to the renderer processes via `contextBridge`.
- **Renderer Processes**:
    - **Control Window**: Contains the logic for audio capture, WebSocket communication, and the caption stabilization engine.
    - **Overlay Window**: A "dumb" renderer that receives UI state updates via IPC to display captions.

## Bug Fixes & Engineering Improvements

### 2026-01-20

#### [FIX] Naming and Connection Issues
- **Problem**: NPM install failed due to private GitHub Package authentication for `@jkang1643/caption-engine`.
- **Solution**: Modified `package.json` to use a local file dependency (`file:../exbabel-caption-engine`), bypassing the need for registry authentication.
- **File**: [package.json](file:///wsl.localhost/Ubuntu/home/jkang1643/projects/Exbabel-Desktop/package.json)

#### [FIX] TypeScript Configuration Errors
- **Problem**: Lint errors related to project references in `tsconfig.json`.
- **Solution**: Enabled `composite: true` in `tsconfig.node.json` to support proper project references as required by the Vite/Electron build setup.
- **File**: [tsconfig.node.json](file:///wsl.localhost/Ubuntu/home/jkang1643/projects/Exbabel-Desktop/tsconfig.node.json)

#### [IMPROVEMENT] Caption Visibility & Browser Debugging
- **Problem**: Users were unable to verify if the translation engine was working when running in browser mode (where Electron IPC is unavailable).
- **Solution**: 
    - Added comprehensive console logging for `Translation Event` and `Caption State`.
    - Implemented a **Caption Preview** section in the Control Window UI that displays live captions locally, ensuring visibility even without the Overlay window.
    - Added safety checks for `window.captionAPI` to prevent crashes in non-Electron environments.
- **File**: [App.tsx](file:///wsl.localhost/Ubuntu/home/jkang1643/projects/Exbabel-Desktop/src/control/App.tsx)

#### [FIX] TTS Voice Dropdown Loading
- **Problem**: TTS voice dropdown was empty in some browser environments due to asynchronous loading of the Web Speech API's voice list.
- **Solution**: 
    - Switched from global `onvoiceschanged` to `addEventListener('voiceschanged', ...)` for better compatibility.
    - Implemented a **10-second polling fallback** that checks for voices every second until they are successfully loaded.
    - Added a **Manual Refresh Button** to the UI to allow users to force-reload voices if browser policies block auto-loading.
    - Added `speechSynthesis.cancel()` on initialization to clear any stuck "speaking" states that block voice loading.
    - Added debug logging in both the `TtsController` and the `App` component to trace voice availability.
- **Files**: [ttsController.ts](file:///wsl.localhost/Ubuntu/home/jkang1643/projects/Exbabel-Desktop/src/control/tts/ttsController.ts), [App.tsx](file:///wsl.localhost/Ubuntu/home/jkang1643/projects/Exbabel-Desktop/src/control/App.tsx)

#### [FIX] Linux/WSL TTS Compatibility
- **Problem**: Voice list returned 0 results in the Electron app when running in a Linux/WSL environment.
- **Solution**: 
    - Added `--enable-speech-dispatcher` flag to the Electron main process.
    - Identified required system dependencies: `speech-dispatcher`, `espeak-ng`, and `speech-dispatcher-espeak-ng`.
- **File**: [main.ts](file:///wsl.localhost/Ubuntu/home/jkang1643/projects/Exbabel-Desktop/electron/main.ts)

#### [FIX] Electron Preload Script ESM Loading Failure
- **Problem**: Preload script failed to load with "require() of ES Module prohibited" error due to standard `vite-plugin-electron` bundling as `.js` in a `"type": "module"` project.
- **Solution**: 
    - Updated `vite.config.ts` to explicitly output the preload script as `preload.mjs`.
    - Modified `main.ts` to prioritize detecting and loading `.mjs` preload files.
    - Reverted `preload.ts` to use modern ESM `import` syntax for consistency.
- **Files**: [vite.config.ts](file:///wsl.localhost/Ubuntu/home/jkang1643/projects/Exbabel-Desktop/vite.config.ts), [main.ts](file:///wsl.localhost/Ubuntu/home/jkang1643/projects/Exbabel-Desktop/electron/main.ts), [preload.ts](file:///wsl.localhost/Ubuntu/home/jkang1643/projects/Exbabel-Desktop/electron/preload.ts)

#### [FIX] TTS Voice List Overflow (13k+ Voices)
- **Problem**: System returned 13,363 voices in WSL, overwhelming the IPC bridge and causing UI freezes and EPIPE errors.
- **Solution**: 
    - Implemented truncation in the UI to only keep and display the first 100 voices.
    - Fixed a `ReferenceError` in the voice refresh button logic.
- **File**: [App.tsx](file:///wsl.localhost/Ubuntu/home/jkang1643/projects/Exbabel-Desktop/src/control/App.tsx)

#### [IMPROVEMENT] Robust Main Process Diagnostics
- **Problem**: Standard `console.log` from Electron's main process was difficult to capture in some WSL environments.
- **Solution**: 
    - Implemented a file-based logger (`main-debug.log`) for the main process.
    - Added IPC logging from preload to main (`log-main` channel).
    - Added listeners for `preload-error` and `did-fail-load` events to provide definitive error messages in the log.
- **Files**: [main.ts](file:///wsl.localhost/Ubuntu/home/jkang1643/projects/Exbabel-Desktop/electron/main.ts), [preload.ts](file:///wsl.localhost/Ubuntu/home/jkang1643/projects/Exbabel-Desktop/electron/preload.ts)


## Current Tech Stack
- **Frontend**: React (TypeScript)
- **Engine**: @jkang1643/caption-engine (Local)
- **Desktop**: Electron
- **Build**: Vite + vite-plugin-electron
- **Audio**: Web Audio API (PCM 16-bit / 16kHz)
- **Communication**: WebSocket (JSON + Base64 Audio)
