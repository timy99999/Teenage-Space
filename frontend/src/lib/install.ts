import { useSyncExternalStore } from 'react';

/** Chromium-only event, missing from the TS DOM typings. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallPlatform = 'ios' | 'android' | 'other';

const ua = navigator.userAgent;

// iPadOS introduces itself as a Mac; a touch screen gives it away.
const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);

export const installPlatform: InstallPlatform = isIOS ? 'ios' : /Android/.test(ua) ? 'android' : 'other';

/** Browsers built into other apps, which can't install anything. Best effort: some of
 *  them look exactly like the real browser, so the instructions mention this case too. */
export const isInAppBrowser =
  /Telegram|Instagram|FBAN|FBAV|VKAndroidApp|vkclient|; wv\)/i.test(ua) || 'TelegramWebviewProxy' in window;

function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

let promptEvent: BeforeInstallPromptEvent | null = null;
let installed = isStandalone();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Call at bootstrap: the browser fires its event once, long before the profile page opens. */
export function initInstall() {
  window.addEventListener('beforeinstallprompt', (e) => {
    // Computers have no button of ours, so leave the browser's own offer alone there.
    if (installPlatform === 'other') return;
    e.preventDefault();
    promptEvent = e as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    promptEvent = null;
    installed = true;
    emit();
  });
}

/** True when running as the app, or once it has been installed from this page. */
export function useInstalled(): boolean {
  return useSyncExternalStore(subscribe, () => installed);
}

/** Opens the system install dialog. False if there is none to open. */
export async function promptInstall(): Promise<boolean> {
  const event = promptEvent;
  if (!event) return false;
  promptEvent = null; // an event can be used only once
  try {
    await event.prompt();
    return true;
  } catch {
    return false;
  }
}
