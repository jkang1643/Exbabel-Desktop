# Exbabel Desktop

Real-time translation desktop app with live caption overlay and text-to-speech.

## Features

- **Live Caption Overlay**: Transparent, always-on-top window showing real-time translations
- **Microphone Capture**: Streams audio to Exbabel backend for translation
- **Text-to-Speech**: Speaks committed translations using Web Speech API
- **Click-through Mode**: Overlay can pass through mouse events to apps behind it

## Quick Start

```bash
# Install dependencies
npm install

# Run in development mode
npm run dev
```

## Configuration

### Environment Presets

| Environment | WebSocket URL |
|-------------|---------------|
| Development | `ws://localhost:3001/api/translate` |
| Production  | `wss://api.exbabel.com/api/translate` |

### API Key

Enter your Exbabel API key in the control window. Keys are stored locally.

## Building

```bash
# Build for distribution
npm run build

# Package without building
npm run pack
```

## Architecture

```
exbabel-desktop/
├── electron/
│   ├── main.ts          # Main process (windows, IPC)
│   └── preload.ts       # Context bridge API
├── src/
│   ├── control/
│   │   ├── App.tsx      # Control window UI
│   │   ├── audio/       # Microphone capture
│   │   ├── ws/          # WebSocket client
│   │   ├── engine/      # Caption engine wrapper
│   │   └── tts/         # Text-to-speech
│   ├── overlay/
│   │   └── Overlay.tsx  # Caption overlay UI
│   └── shared/
│       └── types.ts     # Shared TypeScript types
```

## Manual QA Checklist

### Connection
- [ ] Enter API key and connect to dev/prod
- [ ] Verify WebSocket status shows "Connected"
- [ ] Disconnect cleanly

### Audio Capture
- [ ] Select microphone from dropdown
- [ ] Start listening - verify "Listening" indicator
- [ ] Speak - verify audio chunks increment in debug panel
- [ ] Stop listening - verify audio_end sent

### Captions
- [ ] Speak clearly - see partial text appear in overlay
- [ ] Complete a sentence - see it move to history
- [ ] Verify no duplicate or ghost captions

### TTS
- [ ] Enable TTS toggle
- [ ] Complete a sentence - verify TTS speaks it
- [ ] Verify committed lines speak only once (no duplicates)
- [ ] Test voice selection and speed slider

### Overlay
- [ ] Verify overlay is always-on-top
- [ ] Toggle click-through - verify mouse passes through
- [ ] Drag overlay by handle to reposition
- [ ] Resize overlay window

## Dependencies

- `@jkang1643/caption-engine` - Caption stabilization engine
- `electron` - Desktop framework
- `vite` + `vite-plugin-electron` - Build tooling
- `react` - UI framework

## License

MIT
