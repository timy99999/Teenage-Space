import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

/** Opens what a clicked notification points to when the site is already open (sw.js
 *  sends the path instead of opening a second window). */
export function useNotificationClicks() {
  const navigate = useNavigate();

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === 'open' && typeof e.data.url === 'string') navigate(e.data.url);
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [navigate]);
}
