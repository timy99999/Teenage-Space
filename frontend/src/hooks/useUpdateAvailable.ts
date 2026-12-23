import { useEffect, useState } from 'react';

const CHECK_EVERY_MS = 10 * 60 * 1000;

/** The entry files this page was started from. Their names contain content hashes, so
 *  they change only when the frontend does. Read before any lazy page adds its own. */
const running = Array.from(
  document.querySelectorAll('script[type="module"][src], link[rel="stylesheet"][href]'),
  (el) => el.getAttribute('src') ?? el.getAttribute('href') ?? ''
).filter((url) => url.startsWith('/assets/'));

async function isOutdated(): Promise<boolean> {
  const res = await fetch('/', { cache: 'no-store' });
  if (!res.ok) return false;
  const html = await res.text();
  // Something else answered (a captive portal, say): not a new version.
  if (!html.includes('id="root"')) return false;
  return running.some((url) => !html.includes(url));
}

/** Whether a newer version of the site is out. An installed app can stay open for days
 *  without a reload, so this checks on return to it and, while it is on screen, regularly. */
export function useUpdateAvailable(): boolean {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    if (available || running.length === 0) return;
    let last = Date.now();

    const check = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < CHECK_EVERY_MS) return;
      last = Date.now();
      isOutdated()
        .then((outdated) => outdated && setAvailable(true))
        .catch(() => {});
    };

    const timer = window.setInterval(check, 60 * 1000);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [available]);

  return available;
}
