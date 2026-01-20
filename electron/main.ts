import { app, BrowserWindow, ipcMain, screen } from 'electron';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { existsSync, writeFileSync } from 'fs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

// File-based logging for WSL debugging
const logFile = join(process.cwd(), 'main-debug.log');
const log = (msg: string) => {
    const timestamp = new Date().toISOString();
    const line = `[${timestamp}] ${msg}\n`;
    try {
        writeFileSync(logFile, line, { flag: 'a' });
    } catch (e) { }
    console.log(msg);
};

log('====================================================');
log('[Main] SCRIPT BOOTING...');
log('[Main] __dirname: ' + __dirname);
log('[Main] process.cwd(): ' + process.cwd());
log('====================================================');

let controlWindow: BrowserWindow | null = null;
let overlayWindow: BrowserWindow | null = null;
let isClickThrough = false;

// Enable speech synthesis in Linux/WSL environments
app.commandLine.appendSwitch('enable-speech-dispatcher');


function createControlWindow() {
    const preloadPath1 = join(__dirname, 'preload.mjs');
    const preloadPath2 = join(__dirname, 'preload.js');
    const preloadPath3 = join(process.cwd(), 'dist-electron', 'preload.mjs');
    const preloadPath4 = join(process.cwd(), 'dist-electron', 'preload.js');

    let finalPreload = '';
    if (existsSync(preloadPath1)) finalPreload = preloadPath1;
    else if (existsSync(preloadPath2)) finalPreload = preloadPath2;
    else if (existsSync(preloadPath3)) finalPreload = preloadPath3;
    else if (existsSync(preloadPath4)) finalPreload = preloadPath4;

    log('[Main] Control Preload Path: ' + finalPreload);

    controlWindow = new BrowserWindow({
        width: 800,
        height: 700,
        minWidth: 600,
        minHeight: 500,
        webPreferences: {
            preload: finalPreload,
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: false,
        },
        title: 'Exbabel Desktop',
    });

    if (process.env.VITE_DEV_SERVER_URL) {
        controlWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
        controlWindow.webContents.openDevTools();
    } else {
        controlWindow.loadFile(join(__dirname, '../dist/index.html'));
    }

    controlWindow.webContents.on('did-fail-load', (e, code, desc) => {
        log(`[Main] Control window LOAD FAILED: ${code} - ${desc}`);
    });

    controlWindow.webContents.on('preload-error', (e, path, error) => {
        log(`[Main] Control PRELOAD ERROR: ${path} - ${error.message}`);
    });

    controlWindow.on('closed', () => {
        controlWindow = null;
        // Close overlay when control window closes
        if (overlayWindow) {
            overlayWindow.close();
        }
    });
}

function createOverlayWindow() {
    const primaryDisplay = screen.getPrimaryDisplay();
    const { width, height } = primaryDisplay.workAreaSize;

    const preloadPath1 = join(__dirname, 'preload.mjs');
    const preloadPath2 = join(__dirname, 'preload.js');
    const preloadPath3 = join(process.cwd(), 'dist-electron', 'preload.mjs');
    const preloadPath4 = join(process.cwd(), 'dist-electron', 'preload.js');

    let finalPreload = '';
    if (existsSync(preloadPath1)) finalPreload = preloadPath1;
    else if (existsSync(preloadPath2)) finalPreload = preloadPath2;
    else if (existsSync(preloadPath3)) finalPreload = preloadPath3;
    else if (existsSync(preloadPath4)) finalPreload = preloadPath4;

    log('[Main] Overlay Preload Path: ' + finalPreload);

    overlayWindow = new BrowserWindow({
        width: 800,
        height: 200,
        x: Math.floor((width - 800) / 2),
        y: height - 250,
        frame: false,
        transparent: true,
        alwaysOnTop: true,
        skipTaskbar: true,
        resizable: true,
        hasShadow: false,
        webPreferences: {
            preload: finalPreload,
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: false,
        },
        title: 'Exbabel Captions',
    });

    if (process.env.VITE_DEV_SERVER_URL) {
        overlayWindow.loadURL(`${process.env.VITE_DEV_SERVER_URL}overlay.html`);
    } else {
        overlayWindow.loadFile(join(__dirname, '../dist/overlay.html'));
    }

    overlayWindow.webContents.on('did-fail-load', (e, code, desc) => {
        log(`[Main] Overlay window LOAD FAILED: ${code} - ${desc}`);
    });

    overlayWindow.webContents.on('preload-error', (e, path, error) => {
        log(`[Main] Overlay PRELOAD ERROR: ${path} - ${error.message}`);
    });

    // Start with mouse events enabled (not click-through)
    overlayWindow.setIgnoreMouseEvents(false);

    overlayWindow.on('closed', () => {
        log('[Main] Overlay window closed');
        overlayWindow = null;
    });
    log('[Main] Overlay window created');
}

// IPC Handlers
ipcMain.on('log-main', (_event, msg) => {
    log(msg);
});

ipcMain.on('caption-state', (event, state) => {
    const sender = event.sender.getTitle ? event.sender.getTitle() : 'unknown';
    log(`[Main] Received caption-state from ${sender}: status=${state.status}`);

    if (overlayWindow && !overlayWindow.isDestroyed()) {
        log('[Main] Forwarding state to overlay window');
        overlayWindow.webContents.send('caption-state', state);
    } else {
        log('[Main] Cannot forward state: overlayWindow is null or destroyed');
    }
});

ipcMain.on('toggle-click-through', (_event, enabled: boolean) => {
    log('[Main] Toggling click-through: ' + enabled);
    isClickThrough = enabled;
    if (overlayWindow && !overlayWindow.isDestroyed()) {
        overlayWindow.setIgnoreMouseEvents(enabled, { forward: true });
        overlayWindow.webContents.send('click-through-changed', enabled);
    }
});

ipcMain.handle('get-click-through', () => {
    return isClickThrough;
});

// App lifecycle
app.whenReady().then(() => {
    createControlWindow();
    createOverlayWindow();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createControlWindow();
            createOverlayWindow();
        }
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});
