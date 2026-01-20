/// <reference types="vite/client" />

interface Window {
    captionAPI?: {
        sendToOverlay: (state: any) => void;
        onCaptionState: (callback: (state: any) => void) => () => void;
    };
    windowAPI?: {
        toggleClickThrough: (enabled: boolean) => void;
        getClickThrough: () => Promise<boolean>;
        onClickThroughChanged: (callback: (enabled: boolean) => void) => () => void;
    };
    platform?: {
        isElectron: boolean;
    };
}
