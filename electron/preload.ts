import { contextBridge, ipcRenderer } from 'electron';

// Try to log to main process immediately
try {
    ipcRenderer.send('log-main', '[Preload] SCRIPT EXECUTING IN RENDERER...');
} catch (e) {
    console.error('[Preload] Failed to send log to main:', e);
}

console.log('[Preload] Exposing APIs to main world...');

// Caption API for control window to send state to overlay
contextBridge.exposeInMainWorld('captionAPI', {
    sendToOverlay: (state: any) => {
        ipcRenderer.send('caption-state', state);
    },
    onCaptionState: (callback: (state: any) => void) => {
        const handler = (_event: any, state: any) => callback(state);
        ipcRenderer.on('caption-state', handler);
        return () => ipcRenderer.removeListener('caption-state', handler);
    },
});

// Window API for click-through control
contextBridge.exposeInMainWorld('windowAPI', {
    toggleClickThrough: (enabled: boolean) => {
        ipcRenderer.send('toggle-click-through', enabled);
    },
    getClickThrough: async (): Promise<boolean> => {
        return await ipcRenderer.invoke('get-click-through');
    },
    onClickThroughChanged: (callback: (enabled: boolean) => void) => {
        const handler = (_event: any, enabled: boolean) => callback(enabled);
        ipcRenderer.on('click-through-changed', handler);
        return () => ipcRenderer.removeListener('click-through-changed', handler);
    },
});

// Expose platform info
contextBridge.exposeInMainWorld('platform', {
    isElectron: true,
});

try {
    ipcRenderer.send('log-main', '[Preload] APIs EXPOSED SUCCESSFULLY');
} catch (e) { }
