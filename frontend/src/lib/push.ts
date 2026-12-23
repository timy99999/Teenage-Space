import { api } from './api';

export const pushSupported =
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function decodeKey(base64url: string): Uint8Array<ArrayBuffer> {
  const raw = atob(base64url.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** This device's subscription, if it has one. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/** Tells the server about this device; harmless to repeat. */
export async function saveSubscription(subscription: PushSubscription): Promise<void> {
  const { endpoint, keys } = subscription.toJSON();
  await api.post('/push/subscribe', { endpoint, keys });
}

/** Asks for permission and subscribes. Call straight from a click: browsers ignore the
 *  request otherwise. False if the person said no. */
export async function enablePush(publicKey: string): Promise<boolean> {
  if ((await Notification.requestPermission()) !== 'granted') return false;
  const { pushManager } = await navigator.serviceWorker.ready;
  // A leftover one may belong to an old server key, which makes subscribe() fail.
  await (await pushManager.getSubscription())?.unsubscribe();
  const subscription = await pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: decodeKey(publicKey)
  });
  try {
    await saveSubscription(subscription);
  } catch (err) {
    await subscription.unsubscribe();
    throw err;
  }
  return true;
}

/** Stops notifications on this device. Cancelling in the browser is what counts: the
 *  server drops the address by itself once it stops working. */
export async function disablePush(): Promise<void> {
  const subscription = await currentSubscription();
  if (!subscription) return;
  await Promise.all([
    subscription.unsubscribe(),
    api.post('/push/unsubscribe', { endpoint: subscription.endpoint }).catch(() => {})
  ]);
}
