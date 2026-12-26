import { useSyncExternalStore } from 'react';
import { withCampaign } from './campaign';
import { trackFeature } from './tracking';

/** Chromium-only event, missing from the TS DOM typings. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallPlatform = 'ios' | 'android' | 'other';

/** What to tell the person who agreed to install: Android itself does it silently.
 *  `slow` = the phone has not reported back; it may still have worked. */
export type InstallStatus = 'none' | 'loading' | 'done' | 'slow';

const ua = navigator.userAgent;

// iPadOS introduces itself as a Mac; a touch screen gives it away.
const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);

export const installPlatform: InstallPlatform = isIOS ? 'ios' : /Android/.test(ua) ? 'android' : 'other';

/** Browsers built into other apps, which can't install anything. Best effort: some of
 *  them look exactly like the real browser, so the instructions mention this case too. */
export const isInAppBrowser =
  /Telegram|Instagram|FBAN|FBAV|VKAndroidApp|vkclient|; wv\)/i.test(ua) || 'TelegramWebviewProxy' in window;

/** Android only: leaves the browser built into Telegram, Instagram etc. for Chrome. */
export const openInChromeUrl = `intent://${withCampaign(`https://${window.location.host}/app`).slice('https://'.length)}#Intent;scheme=https;package=com.android.chrome;end`;

const SLOW_AFTER_MS = 60_000;
/** The browser's event comes a moment after the page. Longer waits would outlive the tap,
 *  and the browser opens its dialog only in response to one. */
const PROMPT_WAIT_MS = 2500;
const OFFER_KEY = 'ts-install-offer-after';
const DAY_MS = 24 * 60 * 60 * 1000;

function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

let promptEvent: BeforeInstallPromptEvent | null = null;
let installed = isStandalone();
let status: InstallStatus = 'none';
let slowTimer: number | undefined;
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

function setStatus(next: InstallStatus) {
  window.clearTimeout(slowTimer);
  status = next;
  if (next === 'loading') slowTimer = window.setTimeout(() => setStatus('slow'), SLOW_AFTER_MS);
  emit();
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
    trackFeature('app_install_done');
    snoozeInstallOffer(180);
    setStatus(installPlatform === 'other' ? 'none' : 'done');
  });
}

/** True when running as the app, or once it has been installed from this page. */
export function useInstalled(): boolean {
  return useSyncExternalStore(subscribe, () => installed);
}

export function useInstallStatus(): InstallStatus {
  return useSyncExternalStore(subscribe, () => status);
}

/** Closes the message. If the phone reports the installation later, `done` still shows. */
export function closeInstallStatus() {
  setStatus('none');
}

/** Whether the catalogue may offer the app: not for a while after a refusal or an install. */
export function isInstallOfferDue(): boolean {
  try {
    return Date.now() >= Number(localStorage.getItem(OFFER_KEY) ?? 0);
  } catch {
    return true;
  }
}

export function snoozeInstallOffer(days: number) {
  try {
    localStorage.setItem(OFFER_KEY, String(Date.now() + days * DAY_MS));
  } catch {
    // storage blocked
  }
}

function waitForPrompt(): Promise<void> {
  return new Promise((resolve) => {
    const finish = () => {
      window.clearTimeout(timer);
      unsubscribe();
      resolve();
    };
    const timer = window.setTimeout(finish, PROMPT_WAIT_MS);
    const unsubscribe = subscribe(() => promptEvent && finish());
  });
}

/** Opens the system install dialog. False if there is none to open. */
export async function promptInstall(): Promise<boolean> {
  if (!promptEvent && installPlatform === 'android' && !isInAppBrowser) await waitForPrompt();
  const event = promptEvent;
  if (!event) return false;
  promptEvent = null; // an event can be used only once
  try {
    await event.prompt();
  } catch {
    return false;
  }
  event.userChoice
    .then(({ outcome }) => {
      // `done` may already be there: the order of the two is up to the browser.
      if (outcome === 'accepted' && !installed) setStatus('loading');
    })
    .catch(() => {});
  return true;
}
